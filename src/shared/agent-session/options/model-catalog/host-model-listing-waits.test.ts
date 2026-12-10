import { afterEach, expect, it, vi } from 'vitest'
import {
  HOST_MODEL_LISTING_WAIT_TIMEOUT_MS,
  isHostModelListingWaitInFlight,
  joinHostModelListingWait
} from './host-model-listing-waits'
import { structuredAgentSessionSeedCatalog } from './structured-agent-session-seed-catalog'
import {
  applyStructuredAgentSessionModelCatalog,
  applyStructuredAgentSessionOptions,
  createStructuredAgentSessionOptionState,
  settleStructuredAgentSessionBuiltinCatalog
} from '../structured-agent-session-options'
import {
  structuredAgentSessionMessageSelection,
  structuredAgentSessionShownSnapshot
} from '../view/structured-agent-session-option-view'

afterEach(() => vi.useRealTimers())

it('times out joinHostModelListingWait when the remote promise never settles', async () => {
  vi.useFakeTimers()
  const key = 'env:remote\u0000omp\u0000sess-hang'
  const settled: unknown[] = []
  const leave = joinHostModelListingWait(
    key,
    () => new Promise(() => {}),
    (catalog) => settled.push(catalog)
  )
  try {
    expect(isHostModelListingWaitInFlight(key)).toBe(true)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(settled).toEqual([null])
    expect(isHostModelListingWaitInFlight(key)).toBe(false)
  } finally {
    leave()
  }
})

it('times out joinHostModelListingWait when the host keeps returning listingInProgress', async () => {
  vi.useFakeTimers()
  const key = 'env:remote\u0000opencode\u0000sess-loop'
  const settled: unknown[] = []
  let calls = 0
  const leave = joinHostModelListingWait(
    key,
    async () => {
      calls += 1
      return { origin: 'unknown', listingInProgress: true, waitExpired: true }
    },
    (catalog) => settled.push(catalog)
  )
  try {
    await vi.advanceTimersByTimeAsync(60_000)
    expect(settled.at(-1)).toBeNull()
    expect(isHostModelListingWaitInFlight(key)).toBe(false)
    const callsAtTimeout = calls
    await vi.advanceTimersByTimeAsync(10_000)
    expect(calls).toBe(callsAtTimeout)
  } finally {
    leave()
  }
})

it('falls back to saved default model for failed/empty omp & opencode catalogs without overriding session model', () => {
  const ompSeed = structuredAgentSessionSeedCatalog('omp')
  const openCodeSeed = structuredAgentSessionSeedCatalog('opencode')

  const failed = settleStructuredAgentSessionBuiltinCatalog(
    createStructuredAgentSessionOptionState('omp', ompSeed),
    false,
    true
  )
  expect(failed.listingInProgress).toBe(false)
  expect(failed.catalogLoadFailed).toBe(true)
  const failedModel = structuredAgentSessionShownSnapshot(failed, 'anthropic/claude-opus-4-5').find(
    (d) => d.id === 'model'
  )
  expect(failedModel?.kind.currentValue).toBe('anthropic/claude-opus-4-5')
  expect(failedModel?.kind.type === 'select' ? failedModel.kind.choices : []).toEqual([
    expect.objectContaining({ value: 'anthropic/claude-opus-4-5' })
  ])
  expect(failedModel?.disabledReason).not.toBe('models-loading')
  expect(structuredAgentSessionMessageSelection(failed)).toEqual({})

  const empty = applyStructuredAgentSessionModelCatalog(
    createStructuredAgentSessionOptionState('opencode', openCodeSeed),
    openCodeSeed,
    { origin: 'probe', fetchedAt: 1, models: [] },
    { newLaunch: false }
  )
  expect(empty.listingInProgress).toBe(false)
  expect(empty.catalogLoadFailed).toBe(true)
  expect(
    structuredAgentSessionShownSnapshot(empty, 'openai/gpt-5.4').find((d) => d.id === 'model')?.kind
      .currentValue
  ).toBe('openai/gpt-5.4')

  const existing = applyStructuredAgentSessionOptions(
    failed,
    ompSeed,
    {
      models: [],
      modelsKnown: false,
      current: { model: 'anthropic/claude-sonnet-4-5', acceptedInputSources: { model: 'saved' } }
    },
    { newLaunch: false }
  )
  expect(
    structuredAgentSessionShownSnapshot(existing, 'anthropic/claude-opus-4-5').find(
      (d) => d.id === 'model'
    )?.kind.currentValue
  ).toBe('anthropic/claude-sonnet-4-5')

  const recovered = applyStructuredAgentSessionModelCatalog(
    failed,
    ompSeed,
    {
      origin: 'probe',
      fetchedAt: 2,
      models: [
        { id: 'anthropic/claude-opus-4-5', label: 'Claude Opus 4.5', isDefault: true, efforts: [] }
      ]
    },
    { newLaunch: false }
  )
  expect(recovered.catalogLoadFailed).toBeUndefined()
})

it('uses >=45s wait timeout and delivers late valid results after timeout', async () => {
  vi.useFakeTimers()
  expect(HOST_MODEL_LISTING_WAIT_TIMEOUT_MS).toBeGreaterThanOrEqual(45_000)
  const key = 'env:remote\u0000omp\u0000sess-late'
  let resolveLate!: (c: {
    origin: 'probe'
    fetchedAt: number
    models: { id: string; label: string; isDefault: boolean; efforts: [] }[]
  }) => void
  const settled: unknown[] = []
  const leave = joinHostModelListingWait(
    key,
    () => new Promise((r) => (resolveLate = r)),
    (c) => settled.push(c)
  )
  try {
    await vi.advanceTimersByTimeAsync(HOST_MODEL_LISTING_WAIT_TIMEOUT_MS)
    expect(settled).toEqual([null])
    expect(isHostModelListingWaitInFlight(key)).toBe(false)
    const late = {
      origin: 'probe' as const,
      fetchedAt: 42,
      models: [
        {
          id: 'anthropic/claude-opus-4-5',
          label: 'Claude Opus 4.5',
          isDefault: true,
          efforts: [] as []
        }
      ]
    }
    resolveLate(late)
    await vi.advanceTimersByTimeAsync(0)
    expect(settled).toEqual([null, late])
  } finally {
    leave()
  }
})
