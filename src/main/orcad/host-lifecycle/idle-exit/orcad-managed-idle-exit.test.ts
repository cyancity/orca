import { tmpdir } from 'node:os'
import { afterEach, expect, it } from 'vitest'
import { OrcadIdleExitMonitor } from './orcad-idle-exit-monitor'
import { createOrcadIdleProbes, type OrcadManagedIdleExitPorts } from './orcad-managed-idle-exit'
import {
  createQueuedMessageTestRig,
  type QueuedMessageTestRig
} from '../../../native-chat/agent-session-wire/host/testing/structured-agent-session-queued-message-rig.test-fixture'
import {
  HOST_TEST_NOW as NOW,
  HOST_TEST_SESSION as SESSION
} from '../../../native-chat/agent-session-wire/host/testing/structured-agent-session-host-test-data.test-fixture'
import { appendUsageLimitedTurn } from '../../../native-chat/agent-session-wire/host/testing/structured-agent-session-usage-limited-turn.test-fixture'
import { eventually } from '../../../native-chat/agent-session-wire/host/testing/structured-agent-session-queued-message-rig-provider.test-fixture'

let rig: QueuedMessageTestRig | undefined
afterEach(async () => {
  await rig?.dispose()
  rig = undefined
})

function idlePorts(overrides: Partial<OrcadManagedIdleExitPorts> = {}): OrcadManagedIdleExitPorts {
  return {
    readClientActivity: () => ({ openConnections: 0, requestsInFlight: 0, lastRequestAt: 0 }),
    listTerminals: async () => [],
    countDaemonSessions: async () => 0,
    hasDaemon: () => false,
    agentStates: () => [],
    hasChatProviders: () => false,
    hasPendingUsageLimitContinue: () => false,
    hasStagedMigration: () => false,
    automationsBusy: () => false,
    emulatorsBusy: async () => false,
    activationFenceExists: async () => false,
    ...overrides
  }
}

it('blocks managed idle exit while chatSessionCount is zero if a usage-limit auto-continue is pending, and allows exit once cleared', async () => {
  let clock = 10_000
  let pending = true
  let stopped = false
  const probes = createOrcadIdleProbes(
    { timeoutMs: 1_000, activationRoot: tmpdir() },
    idlePorts({
      hasChatProviders: () => false,
      hasPendingUsageLimitContinue: () => pending
    })
  )
  const monitor = new OrcadIdleExitMonitor({
    timeoutMs: 1_000,
    probes,
    lastClientActivityAt: () => 0,
    now: () => clock,
    log: () => {},
    onIdle: () => {
      stopped = true
      return true
    }
  })

  expect(await monitor.check()).toBe(false)
  clock += 5_000
  expect(await monitor.check()).toBe(false)
  expect(stopped).toBe(false)

  pending = false
  expect(await monitor.check()).toBe(false)
  clock += 1_000
  expect(await monitor.check()).toBe(true)
  expect(stopped).toBe(true)
})

it('reports pending usage-limit auto-continue on StructuredAgentSessionHost after cold eviction and clears once cancelled', async () => {
  let clock = NOW
  const reset = NOW + 5 * 60 * 60_000
  const current = await createQueuedMessageTestRig({
    now: () => clock,
    restartable: true,
    usageLimitAutoContinue: {
      isEnabled: () => true,
      isWorkspaceAsleep: () => false,
      subscribe: () => () => {}
    }
  })
  rig = current
  const { host, store } = current
  await eventually(() =>
    expect(host.collaboratorsForTests().sessions.get(SESSION)?.child?.phase).toBe('ready')
  )
  await store.setSessionTabVisibility(SESSION, true)
  const fence = store.getRecord(SESSION)!.lease.runtimeFence
  await appendUsageLimitedTurn(current.journal(), { fence, resetsAt: reset })
  await current.quitRestartHostProcess()

  // After cold restart, no loaded chat sessions remain, yet the cold usage-limit cut is pending.
  expect(current.host.chatSessionCount()).toBe(0)
  expect(current.host.hasPendingUsageLimitContinue()).toBe(true)

  // After the initial cold sweep discovers the cut, pending remains true until reset or cancel.
  await current.host.usageLimitContinue.tick()
  expect(current.host.chatSessionCount()).toBe(0)
  expect(current.host.hasPendingUsageLimitContinue()).toBe(true)

  // Cancelling the pending cut clears the blocker immediately.
  const cut = await current.host.usageLimitContinue.readCleanupUsageLimitWait(SESSION)
  expect(cut).toBe('waiting')
  const savedCut = await current.host
    .conversation(SESSION)
    .then((s) => s.journal.reads.usageLimitCut())
  await current.host.usageLimitContinue.cancel({
    sessionId: SESSION,
    turnItemId: savedCut!.turnItemId,
    resetsAt: reset
  })
  expect(current.host.hasPendingUsageLimitContinue()).toBe(false)
})
