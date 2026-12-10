import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import type * as VersionProbeModule from '../../agent-launch/preflight/agent-cli-version-probe'
import { runAgentModelCatalogListing } from '../../native-chat/agent-model-catalog/agent-model-catalog-probe-runner'
import { acpLaunchSpecFor } from '../launch/acp-launch-registry'

const versionProbeState = vi.hoisted(
  (): { intercept: boolean; timeoutMs: number | null | undefined } => ({
    intercept: false,
    timeoutMs: undefined
  })
)

vi.mock('../../agent-launch/preflight/agent-cli-version-probe', async (importOriginal) => {
  const actual = await importOriginal<typeof VersionProbeModule>()
  return {
    ...actual,
    readAgentCliVersion: async (input: VersionProbeModule.AgentCliVersionInput) => {
      if (versionProbeState.intercept) {
        versionProbeState.timeoutMs = input.timeoutMs
        return { version: '18.1.9' }
      }
      return actual.readAgentCliVersion(input)
    }
  }
})

import { createAcpModelCatalogProbe } from './acp-model-catalog-probe'

const tempRoots: string[] = []

afterEach(async () => {
  versionProbeState.intercept = false
  versionProbeState.timeoutMs = undefined
  vi.useRealTimers()
  for (const root of tempRoots.splice(0)) {
    await rm(root, { recursive: true, force: true })
  }
})

it('times out a hung omp/opencode ACP model probe and closes the child connection', async () => {
  const root = await mkdtemp(join(tmpdir(), 'acp-probe-timeout-'))
  tempRoots.push(root)
  vi.useFakeTimers()
  const spec = acpLaunchSpecFor('omp')!
  const exitHandlers = new Set<() => void>()
  const close = vi.fn(async () => {
    for (const handler of exitHandlers) {
      handler()
    }
    return true
  })
  const connected = Promise.withResolvers<void>()
  const probe = createAcpModelCatalogProbe(spec, {
    dataDirectory: root,
    homePath: root,
    resolveEnvironment: async () => ({ PATH: '/usr/bin', HOME: root }),
    resolveCommand: () => '/usr/bin/omp',
    probeVersion: async () => ({ version: '18.1.9' }),
    connectSession: () => {
      connected.resolve()
      return {
        initialize: () => new Promise(() => {}),
        start: () => new Promise(() => {}),
        setConfigOption: () => new Promise(() => {}),
        deleteSession: async () => ({}),
        close,
        onExit: (handler: () => void) => {
          exitHandlers.add(handler)
        }
      }
    }
  })

  const runPromise = probe({ variable: 'PI_CODING_AGENT_DIR', path: root }, { workspacePath: root })
  const rejection = runPromise.then(
    () => null,
    (error: unknown) => error
  )
  await connected.promise
  await vi.advanceTimersByTimeAsync(119_999)
  expect(close).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  expect(close).toHaveBeenCalledTimes(1)
  expect(String(await rejection)).toMatch(/timed out/i)
})

it('passes a finite timeout to CLI version probing instead of null', async () => {
  const root = await mkdtemp(join(tmpdir(), 'acp-version-timeout-'))
  tempRoots.push(root)
  versionProbeState.intercept = true
  const spec = {
    ...acpLaunchSpecFor('omp')!,
    modelDiscovery: {
      kind: 'command' as const,
      args: ['models'],
      parse: () => [
        {
          id: 'anthropic/claude-opus-4-5',
          label: 'Claude Opus 4.5',
          isDefault: true,
          efforts: []
        }
      ],
      listingNamesConfiguredModel: false
    }
  }
  const probe = createAcpModelCatalogProbe(spec, {
    dataDirectory: root,
    homePath: root,
    resolveEnvironment: async () => ({ PATH: '/usr/bin', HOME: root }),
    resolveCommand: () => '/usr/bin/omp',
    runListing: async () => 'ok'
  })

  await probe({ variable: 'PI_CODING_AGENT_DIR', path: root }, { workspacePath: root })
  expect(
    typeof versionProbeState.timeoutMs === 'number' &&
      Number.isFinite(versionProbeState.timeoutMs) &&
      versionProbeState.timeoutMs > 0 &&
      versionProbeState.timeoutMs <= 120_000
  ).toBe(true)
})

it('times out the command modelDiscovery branch and terminates the hung child process', async () => {
  const root = await mkdtemp(join(tmpdir(), 'acp-cmd-timeout-'))
  tempRoots.push(root)
  const spec = {
    ...acpLaunchSpecFor('omp')!,
    modelDiscovery: {
      kind: 'command' as const,
      args: ['models'],
      parse: () => [],
      listingNamesConfiguredModel: false
    }
  }
  let observedTimeoutMs: number | null | undefined
  const probe = createAcpModelCatalogProbe(spec, {
    dataDirectory: root,
    homePath: root,
    resolveEnvironment: async () => ({ PATH: '/usr/bin', HOME: root }),
    resolveCommand: () => '/usr/bin/omp',
    probeVersion: async () => ({ version: '18.1.9' }),
    runListing: (launch, options) => {
      observedTimeoutMs = options.timeoutMs
      return runAgentModelCatalogListing(
        {
          command: process.execPath,
          args: ['-e', 'setInterval(() => {}, 60000)'],
          cwd: launch.cwd
        },
        { ...options, timeoutMs: 150 }
      )
    }
  })

  await expect(
    probe({ variable: 'PI_CODING_AGENT_DIR', path: root }, { workspacePath: root })
  ).rejects.toThrow(/did not list models within 150ms/i)
  expect(observedTimeoutMs).toBe(120_000)
})
