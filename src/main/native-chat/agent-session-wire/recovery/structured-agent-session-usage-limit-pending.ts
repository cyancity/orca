import {
  switchFreeIdentity as attemptIdentity,
  type HostUsageLimitCut
} from './structured-agent-session-usage-limit-chain'
import type { UsageLimitContinueDeps } from './structured-agent-session-usage-limit-continue-deps'
import { cancelsCut, openUsageLimitChats } from './structured-agent-session-usage-limit-disposition'
import type { UsageLimitColdCuts } from './structured-agent-session-usage-limit-cold-cuts'
import type { UsageLimitTrackedAttempt } from './structured-agent-session-usage-limit-send'

/** Tracks open chats still awaiting an automatic usage-limit continue so managed orcad stays alive. */
export class UsageLimitPendingTracker {
  private sweptOnce = false
  private readonly cuts = new Map<string, HostUsageLimitCut>()

  constructor(
    private readonly deps: {
      isDisposed: () => boolean
      isEnabled: () => boolean
      store: UsageLimitContinueDeps['host']['store']
      cold: Pick<UsageLimitColdCuts, 'hasUnread'>
      attempts: ReadonlyMap<string, UsageLimitTrackedAttempt>
      eligible: (id: string, cut: HostUsageLimitCut) => boolean
    }
  ) {}

  note(id: string, cut: HostUsageLimitCut | null): void {
    if (cut && this.isPendingCut(id, cut)) {
      this.cuts.set(id, cut)
    } else {
      this.cuts.delete(id)
    }
  }

  delete(id: string): void {
    this.cuts.delete(id)
  }

  markSwept(): void {
    this.sweptOnce = true
  }

  retain(shown: ReadonlySet<string>): void {
    for (const id of this.cuts.keys()) {
      if (!shown.has(id)) {
        this.cuts.delete(id)
      }
    }
  }

  clear(): void {
    this.cuts.clear()
  }

  hasPending(): boolean {
    if (this.deps.isDisposed() || !this.deps.isEnabled()) {
      return false
    }
    const visible = openUsageLimitChats(this.deps.store)
    if ((!this.sweptOnce && visible.length > 0) || this.deps.cold.hasUnread(visible)) {
      return true
    }
    for (const [id, cut] of this.cuts) {
      if (this.isPendingCut(id, cut)) {
        return true
      }
    }
    return false
  }

  private isPendingCut(id: string, cut: HostUsageLimitCut): boolean {
    const record = this.deps.store.getRecord(id)
    if (cancelsCut(record?.usageLimitContinueCancel, cut)) {
      return false
    }
    const attempt = this.deps.attempts.get(id)
    const sameAttempt = attempt?.identity === attemptIdentity(cut) ? attempt : undefined
    return !sameAttempt?.unconfirmed && (sameAttempt?.count ?? 0) < 5 && this.deps.eligible(id, cut)
  }
}
