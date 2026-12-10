import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { acpLaunchSpecFor } from '../launch/acp-launch-registry'
import { createAcpModelCatalogProbe } from './acp-model-catalog-probe'

const tempRoots: string[] = []

afterEach(async () => {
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
