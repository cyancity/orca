import type { UsageLimitSweepDeps } from './structured-agent-session-host-background'
import {
  usageLimitContinueIdentity as identity,
  type HostUsageLimitCut
} from './structured-agent-session-usage-limit-chain'
import type { UsageLimitAccountHolds } from './structured-agent-session-usage-limit-account-hold'
import type { UsageLimitColdCuts } from './structured-agent-session-usage-limit-cold-cuts'

/** Subscribes to auto-continue and account-switching toggles, notifying listeners and republishing schedules. */
export function subscribeUsageLimitSettings(args: {
  deps: UsageLimitSweepDeps
  enabled: () => boolean
  switchingOn: () => boolean
  onEnabledChanged: () => void
  onTick: () => void
  publishScheduled: () => Promise<void>
}): (() => void) | undefined {
  const { deps, enabled, switchingOn, onEnabledChanged, onTick, publishScheduled } = args
  let prev = `${enabled()}:${switchingOn()}`
  return deps.host.usageLimitAutoContinue?.subscribe(() => {
    const isEnabled = enabled()
    const isSwitching = switchingOn()
    const next = `${isEnabled}:${isSwitching}`
    if (next !== prev) {
      if (prev.startsWith('true:') !== isEnabled) {
        onEnabledChanged()
      }
      prev = next
      if (!isEnabled || !isSwitching) {
        onTick()
      }
      void publishScheduled().catch((error: unknown) =>
        deps.host.logger.warn('publishing usage-limit schedules failed', {
          scope: 'usage-limit-continue',
          error
        })
      )
    }
  })
}

export function updateUsageLimitCancel(args: {
  deps: UsageLimitSweepDeps
  cold: UsageLimitColdCuts
  holds: UsageLimitAccountHolds
  activeCut: (id: string, read: HostUsageLimitCut | null) => HostUsageLimitCut | null
  input: { sessionId: string; turnItemId: string; resetsAt: number }
  write: (id: string, cut: { turnItemId: string; resetsAt: number }) => Promise<unknown>
  allowSwitch?: boolean
}): Promise<void> {
  const { deps, cold, holds, activeCut, input, write, allowSwitch = false } = args
  return deps.serialize(input.sessionId, async () => {
    const read = activeCut(input.sessionId, await cold.read(input.sessionId, true))
    const cut = read && holds.withSwitchReset(input.sessionId, read)
    const switched = allowSwitch && cut?.resetFromSwitch && cut.turnItemId === input.turnItemId
    if (!cut || (identity(cut) !== identity(input) && !switched)) {
      return
    }
    await write(input.sessionId, { turnItemId: input.turnItemId, resetsAt: input.resetsAt })
    if (allowSwitch) {
      const provider = deps.host.store.getRecord(input.sessionId)?.provider
      deps.host.usageLimitAutoContinue?.allowSwitchForCut?.(provider, cut.turnEndedAt)
    }
    deps.publish(input.sessionId)
  })
}
