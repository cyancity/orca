import type { AgentSessionModelCatalogResult } from '../../agent-session-wire'

// Coalesce picker reads per chat across mounts/effects: sent remote requests cannot be withdrawn.
// Continue bounded reads while interested joiners remain.

/** Bounded total wait for a host listing; covers one 30s host wait plus slow remote transit margin. */
export const HOST_MODEL_LISTING_WAIT_TIMEOUT_MS = 45_000

/** Null when the read failed or timed out. */
export type HostModelListingJoiner = (catalog: AgentSessionModelCatalogResult | null) => void

type ListingWait = {
  joiners: Set<HostModelListingJoiner>
  continuation: ReturnType<typeof setTimeout> | null
  timeout: ReturnType<typeof setTimeout> | null
  timedOut: boolean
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

const isValidLateCatalog = (
  catalog: AgentSessionModelCatalogResult | null
): catalog is AgentSessionModelCatalogResult =>
  catalog !== null &&
  catalog.origin !== 'unknown' &&
  catalog.models.length > 0 &&
  !catalog.listingInProgress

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
      timedOut: false,
      ended: false
    }
    wait = started
    waits.set(key, started)
    const detach = (end: boolean): void => {
      if (end) {
        started.ended = true
        started.joiners.clear()
      }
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
    const notify = (
      catalog: AgentSessionModelCatalogResult | null,
      recipients: readonly HostModelListingJoiner[] = [...started.joiners]
    ): void => {
      for (const joiner of recipients) {
        joiner(catalog)
      }
    }
    const settle = (catalog: AgentSessionModelCatalogResult | null): void => {
      if (started.ended) {
        return
      }
      if (started.timedOut) {
        if (isValidLateCatalog(catalog)) {
          const recipients = [...started.joiners]
          detach(true)
          notify(catalog, recipients)
        }
        return
      }
      const continues = Boolean(catalog?.listingInProgress && started.joiners.size > 0)
      const recipients = [...started.joiners]
      if (!continues) {
        detach(true)
      }
      try {
        notify(catalog, recipients)
      } finally {
        if (!started.ended && !started.timedOut) {
          if (catalog?.listingInProgress && started.joiners.size > 0) {
            // A fast host reply must not turn a queued listing into a request spin.
            started.continuation = setTimeout(run, 1_000)
          } else {
            detach(true)
          }
        }
      }
    }
    const expire = (): void => {
      if (started.ended || started.timedOut) {
        return
      }
      started.timedOut = true
      detach(false)
      notify(null)
    }
    const run = (): void => {
      if (started.ended || started.timedOut) {
        return
      }
      started.continuation = null
      new Promise<AgentSessionModelCatalogResult>((resolve) => resolve(read())).then(settle, () =>
        settle(null)
      )
    }
    if (timeoutMs > 0 && Number.isFinite(timeoutMs)) {
      started.timeout = setTimeout(expire, timeoutMs)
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

/** Bounds a single catalog read while still forwarding a late valid non-empty result if still current. */
export function runBoundedHostModelCatalogRead(args: {
  read: () => Promise<AgentSessionModelCatalogResult>
  timeoutMs: number
  isStale: () => boolean
  onTimeout: () => void
  onResult: (catalog: AgentSessionModelCatalogResult, late: boolean) => void
}): () => void {
  let timedOut = false
  const timer =
    args.timeoutMs > 0 && Number.isFinite(args.timeoutMs)
      ? setTimeout(() => {
          timedOut = true
          if (!args.isStale()) {
            args.onTimeout()
          }
        }, args.timeoutMs)
      : undefined
  void args.read().then(
    (catalog) => {
      clearTimeout(timer)
      if (args.isStale()) {
        return
      }
      if (!timedOut) {
        args.onResult(catalog, false)
      } else if (isValidLateCatalog(catalog)) {
        args.onResult(catalog, true)
      }
    },
    () => {
      clearTimeout(timer)
      if (!args.isStale() && !timedOut) {
        args.onTimeout()
      }
    }
  )
  return () => clearTimeout(timer)
}
