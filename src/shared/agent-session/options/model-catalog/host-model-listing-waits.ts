import type { AgentSessionModelCatalogResult } from '../../agent-session-wire'

// Coalesce picker reads per chat across mounts/effects: sent remote requests cannot be withdrawn.
// Continue bounded reads while interested joiners remain.

/** Bounded total wait for a host listing; covers one 30s host wait plus transit overhead. */
export const HOST_MODEL_LISTING_WAIT_TIMEOUT_MS = 35_000

/** Null when the read failed or timed out. */
export type HostModelListingJoiner = (catalog: AgentSessionModelCatalogResult | null) => void

type ListingWait = {
  joiners: Set<HostModelListingJoiner>
  continuation: ReturnType<typeof setTimeout> | null
  timeout: ReturnType<typeof setTimeout> | null
  ended: boolean
}
type HostModelListingTransport = { close: () => void }
const waits = new Map<string, ListingWait>()
const ownerWaits = new WeakMap<HostModelListingTransport, Map<string, ListingWait>>()

function listingWaits(owner?: HostModelListingTransport): Map<string, ListingWait> {
  if (!owner) {
    return waits
  }
  let owned = ownerWaits.get(owner)
  if (!owned) {
    owned = new Map()
    ownerWaits.set(owner, owned)
  }
  return owned
}

/** Joins the chat's waiting read, started by `read` only when none is in flight. Returns `leave`. */
export function joinHostModelListingWait(
  key: string,
  read: () => Promise<AgentSessionModelCatalogResult>,
  onSettled: HostModelListingJoiner,
  owner?: HostModelListingTransport,
  timeoutMs = HOST_MODEL_LISTING_WAIT_TIMEOUT_MS
): () => void {
  const waits = listingWaits(owner)
  let wait = waits.get(key)
  if (!wait) {
    const started: ListingWait = {
      joiners: new Set(),
      continuation: null,
      timeout: null,
      ended: false
    }
    wait = started
    waits.set(key, started)
    const finish = (): void => {
      started.ended = true
      if (started.continuation !== null) {
        clearTimeout(started.continuation)
        started.continuation = null
      }
      if (started.timeout !== null) {
        clearTimeout(started.timeout)
        started.timeout = null
      }
      if (waits.get(key) === started) {
        waits.delete(key)
      }
    }
    const notify = (catalog: AgentSessionModelCatalogResult | null): void => {
      for (const joiner of started.joiners) {
        joiner(catalog)
      }
    }
    const settle = (catalog: AgentSessionModelCatalogResult | null): void => {
      if (started.ended) {
        return
      }
      const continues = Boolean(catalog?.listingInProgress && started.joiners.size > 0)
      if (!continues) {
        finish()
      }
      try {
        notify(catalog)
      } finally {
        if (!started.ended) {
          if (catalog?.listingInProgress && started.joiners.size > 0) {
            // A fast host reply must not turn a queued listing into a request spin.
            started.continuation = setTimeout(run, 1_000)
          } else {
            finish()
          }
        }
      }
    }
    const run = (): void => {
      if (started.ended) {
        return
      }
      started.continuation = null
      new Promise<AgentSessionModelCatalogResult>((resolve) => resolve(read())).then(settle, () =>
        settle(null)
      )
    }
    if (timeoutMs > 0 && Number.isFinite(timeoutMs)) {
      started.timeout = setTimeout(() => settle(null), timeoutMs)
    }
    run()
  }
  wait.joiners.add(onSettled)
  const joined = wait
  return () => {
    joined.joiners.delete(onSettled)
    if (joined.joiners.size === 0 && joined.continuation !== null) {
      joined.ended = true
      clearTimeout(joined.continuation)
      joined.continuation = null
      if (joined.timeout !== null) {
        clearTimeout(joined.timeout)
        joined.timeout = null
      }
      if (waits.get(key) === joined) {
        waits.delete(key)
      }
    }
  }
}

export function isHostModelListingWaitInFlight(
  key: string,
  owner?: HostModelListingTransport
): boolean {
  return listingWaits(owner).has(key)
}
