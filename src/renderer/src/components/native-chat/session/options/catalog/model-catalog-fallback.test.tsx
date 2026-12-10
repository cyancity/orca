// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { AgentSessionModelCatalogResult } from '../../../../../../../shared/agent-session/agent-session-wire'
import type { AgentSessionOptionsResult } from '../../../../../../../shared/agent-session/options/protocol/agent-session-options-result'
import type { RuntimeClientTarget } from '../../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { AGENT_SESSION_MODEL_EFFORT_DISCOVERY_CAPABILITY } from '../../../../../../../shared/agent-session/capabilities/structured-agent-session-surface-capabilities'
import type * as HostCapModule from '@/runtime/native-chat/host-capabilities/structured-agent-session-host-capability'
import type * as AcquisitionModule from '../../../../agent/agent-launch-picker-acquisition'
import { TooltipProvider } from '../../../../ui/tooltip'

const mocks = vi.hoisted(
  (): {
    switcherReleased: boolean
    effortDiscoverySupported: boolean
    modelCatalogImpl: (params: Record<string, unknown>) => Promise<AgentSessionModelCatalogResult>
    optionsImpl: () => Promise<AgentSessionOptionsResult>
    catalogCalls: Record<string, unknown>[]
    pickerRetries: [string, string, boolean | undefined][]
  } => ({
    switcherReleased: false,
    effortDiscoverySupported: false,
    modelCatalogImpl: async () => ({ origin: 'unknown' }),
    optionsImpl: async () => ({
      models: [],
      modelsKnown: false,
      current: { defaulted: [], acceptedInputSources: {} }
    }),
    catalogCalls: [],
    pickerRetries: []
  })
)

vi.mock(
  '../../../../../../../shared/agent-session/lifecycle/provider-switch/agent-session-provider-switch-release',
  () => ({ isAgentSessionProviderSwitchReleased: () => mocks.switcherReleased })
)

vi.mock(
  '@/runtime/native-chat/host-capabilities/structured-agent-session-host-capability',
  async (importOriginal) => {
    const actual = await importOriginal<typeof HostCapModule>()
    return {
      ...actual,
      useStructuredAgentSessionHostCapabilityState: (
        target: RuntimeClientTarget | null,
        capability: string
      ) =>
        target &&
        mocks.effortDiscoverySupported &&
        capability === AGENT_SESSION_MODEL_EFFORT_DISCOVERY_CAPABILITY
          ? 'supported'
          : actual.useStructuredAgentSessionHostCapabilityState(target, capability)
    }
  }
)

vi.mock('../../../../agent/agent-launch-picker-acquisition', async (importOriginal) => {
  const actual = await importOriginal<typeof AcquisitionModule>()
  return {
    ...actual,
    retryAgentPickerCatalog: (key: string, agent: string, relist?: boolean) => {
      mocks.pickerRetries.push([key, agent, relist])
    }
  }
})

vi.mock('@/runtime/native-chat/requests/structured-agent-session-call', () => ({
  callStructuredAgentSession: vi.fn(
    (_target: RuntimeClientTarget, method: string, params?: Record<string, unknown>) => {
      if (method === 'agentSession.modelCatalog') {
        mocks.catalogCalls.push(params ?? {})
        return mocks.modelCatalogImpl(params ?? {})
      }
      return method === 'agentSession.options' ? mocks.optionsImpl() : Promise.resolve({})
    }
  )
}))

import { useStructuredAgentSessionOptions } from '../structured/use-structured-agent-session-options'
import { NativeChatSessionOptionPickers } from '../controls/NativeChatSessionOptionPickers'
import type { NativeChatHarnessSwitchControl } from '../structured/use-native-chat-harness-switch'

const REMOTE_TARGET: RuntimeClientTarget = { kind: 'environment', environmentId: 'remote-host' }

function TestModelPicker(props: {
  agent: 'omp' | 'opencode' | 'claude'
  sessionId: string
  savedDefaultModel?: string
  harnessSwitch?: NativeChatHarnessSwitchControl | null
}) {
  const options = useStructuredAgentSessionOptions({
    agent: props.agent,
    sessionId: props.sessionId,
    target: REMOTE_TARGET,
    transportEnabled: true,
    isVisible: true,
    providerVisible: true,
    fence: 1,
    turnId: null,
    unloadedTurnRevisions: undefined,
    mutate: async () => null,
    savedDefaultModel: props.savedDefaultModel
  })
  return (
    <TooltipProvider>
      <NativeChatSessionOptionPickers
        surface={options.optionSurface}
        snapshot={options.optionSnapshot}
        harnessSwitch={props.harnessSwitch}
        isWorking={false}
      />
    </TooltipProvider>
  )
}

const flush = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))

function expectFallbackOpenWithRetry(label: string) {
  const trigger = screen.getByRole('button')
  expect(trigger.getAttribute('aria-disabled')).toBeNull()
  expect(trigger.textContent).toContain(label)
  fireEvent.click(trigger)
  expect(screen.getAllByText(label).length).toBeGreaterThanOrEqual(2)
  expect(screen.getByRole('status').textContent).toMatch(/retry|load/i)
  return screen.getByRole('button', { name: /retry/i })
}

beforeEach(() => {
  vi.useFakeTimers()
  mocks.switcherReleased = false
  mocks.effortDiscoverySupported = false
  mocks.catalogCalls = []
  mocks.pickerRetries = []
  mocks.modelCatalogImpl = async () => ({ origin: 'unknown' })
  mocks.optionsImpl = async () => ({
    models: [],
    modelsKnown: false,
    current: { defaulted: [], acceptedInputSources: {} }
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const OMP_CATALOG: AgentSessionModelCatalogResult = {
  origin: 'probe',
  fetchedAt: 10,
  models: [
    { id: 'anthropic/claude-opus-4-5', label: 'Claude Opus 4.5', isDefault: true, efforts: [] },
    { id: 'anthropic/claude-sonnet-4-5', label: 'Claude Sonnet 4.5', isDefault: false, efforts: [] }
  ]
}

it('shows saved default model and retries when remote modelCatalog rejects', async () => {
  mocks.modelCatalogImpl = () => Promise.reject(new Error('remote host unreachable'))
  render(
    <TestModelPicker agent="omp" sessionId="s-rej" savedDefaultModel="anthropic/claude-opus-4-5" />
  )
  await flush(50)
  const retry = expectFallbackOpenWithRetry('Anthropic Claude Opus 4.5')

  mocks.modelCatalogImpl = async () => OMP_CATALOG
  const before = mocks.catalogCalls.length
  fireEvent.click(retry)
  await flush(50)
  expect(mocks.catalogCalls.length).toBeGreaterThan(before)
  expect(screen.getByText('Claude Sonnet 4.5')).toBeTruthy()
})

it('shows saved default model and retry notice when remote modelCatalog returns empty', async () => {
  mocks.modelCatalogImpl = async () => ({ origin: 'probe', fetchedAt: 1, models: [] })
  render(
    <TestModelPicker agent="opencode" sessionId="s-empty" savedDefaultModel="openai/gpt-5.4" />
  )
  await flush(50)
  expectFallbackOpenWithRetry('Openai GPT 5.4')
})

it('exits loading on timeout when remote keeps returning listingInProgress', async () => {
  mocks.modelCatalogImpl = async () => ({
    origin: 'unknown',
    listingInProgress: true,
    waitExpired: true
  })
  render(
    <TestModelPicker agent="omp" sessionId="s-loop" savedDefaultModel="anthropic/claude-opus-4-5" />
  )
  await flush(50)
  expect(screen.getByRole('button').getAttribute('aria-disabled')).toBe('true')
  await flush(60_000)
  expectFallbackOpenWithRetry('Anthropic Claude Opus 4.5')
})

it('exits loading on timeout when remote request promise never resolves', async () => {
  mocks.modelCatalogImpl = () => new Promise(() => {})
  mocks.optionsImpl = () => new Promise(() => {})
  render(<TestModelPicker agent="opencode" sessionId="s-hang" savedDefaultModel="openai/gpt-5.4" />)
  await flush(60_000)
  expectFallbackOpenWithRetry('Openai GPT 5.4')
})

const switcher = (
  entries: NonNullable<NativeChatHarnessSwitchControl['entries']>
): NativeChatHarnessSwitchControl => ({
  activeAgent: 'omp',
  pendingSwitch: null,
  selectedAgent: 'omp',
  switching: false,
  target: REMOTE_TARGET,
  entries,
  switchTo: async () => true
})

const switcherEntry = (
  agent: 'omp' | 'claude',
  label: string,
  extra: Partial<NonNullable<NativeChatHarnessSwitchControl['entries']>[number]> = {}
): NonNullable<NativeChatHarnessSwitchControl['entries']>[number] => ({
  agent,
  label,
  rows: [],
  surfaces: ['chat'],
  defaultSurface: 'chat',
  terminal: {},
  structured: {},
  catalog: { origin: 'unknown' },
  catalogRead: 'failed',
  ...extra
})

it('shows saved default model and retry notice in harness switcher popover on failure', async () => {
  mocks.switcherReleased = true
  mocks.modelCatalogImpl = () => Promise.reject(new Error('remote host unreachable'))
  render(
    <TestModelPicker
      agent="omp"
      sessionId="s-sw"
      savedDefaultModel="anthropic/claude-opus-4-5"
      harnessSwitch={switcher([switcherEntry('omp', 'OMP')])}
    />
  )
  await flush(50)
  expectFallbackOpenWithRetry('Anthropic Claude Opus 4.5')
})

it('does not leak fallback default model into selectedModel or fire an extra RPC on failure', async () => {
  mocks.effortDiscoverySupported = true
  mocks.modelCatalogImpl = () => Promise.reject(new Error('remote host unreachable'))
  render(
    <TestModelPicker
      agent="omp"
      sessionId="s-no-leak"
      savedDefaultModel="anthropic/claude-opus-4-5"
    />
  )
  await flush(50)
  expect(mocks.catalogCalls).toHaveLength(1)
  expect(mocks.catalogCalls[0]?.selectedModel).toBeUndefined()
})

it('applies late-arriving valid catalogs after timeout for both omp and built-in claude', async () => {
  let resolveOmp!: (catalog: AgentSessionModelCatalogResult) => void
  mocks.modelCatalogImpl = () => new Promise((resolve) => (resolveOmp = resolve))
  const omp = render(
    <TestModelPicker
      agent="omp"
      sessionId="s-late-omp"
      savedDefaultModel="anthropic/claude-opus-4-5"
    />
  )
  await flush(20_000)
  expectFallbackOpenWithRetry('Anthropic Claude Opus 4.5')
  resolveOmp(OMP_CATALOG)
  await flush(50)
  expect(screen.getByText('Claude Sonnet 4.5')).toBeTruthy()
  expect(screen.queryByRole('status')).toBeNull()
  omp.unmount()

  let resolveClaude!: (catalog: AgentSessionModelCatalogResult) => void
  mocks.modelCatalogImpl = () => new Promise((resolve) => (resolveClaude = resolve))
  render(<TestModelPicker agent="claude" sessionId="s-late-claude" />)
  await flush(20_000)
  resolveClaude({
    origin: 'probe',
    fetchedAt: 100,
    models: [
      { id: 'claude-custom-late', label: 'Claude Custom Late', isDefault: true, efforts: [] }
    ]
  })
  await flush(50)
  fireEvent.click(screen.getByRole('button'))
  expect(screen.getByText('Claude Custom Late')).toBeTruthy()
})

it('sends relist: true on explicit Retry in both combobox and harness switcher, not on automatic open', async () => {
  mocks.modelCatalogImpl = () => Promise.reject(new Error('remote failed'))
  const combo = render(
    <TestModelPicker
      agent="omp"
      sessionId="s-relist-combo"
      savedDefaultModel="anthropic/claude-opus-4-5"
    />
  )
  await flush(50)
  const retry = expectFallbackOpenWithRetry('Anthropic Claude Opus 4.5')
  await flush(50)
  expect(mocks.catalogCalls.every((call) => call.relist === undefined)).toBe(true)
  fireEvent.click(retry)
  await flush(50)
  expect(mocks.catalogCalls.at(-1)?.relist).toBe(true)
  combo.unmount()

  mocks.switcherReleased = true
  render(
    <TestModelPicker
      agent="omp"
      sessionId="s-relist-sw"
      savedDefaultModel="anthropic/claude-opus-4-5"
      harnessSwitch={switcher([switcherEntry('omp', 'OMP', { ownerKey: 'owner-1' })])}
    />
  )
  await flush(50)
  fireEvent.click(expectFallbackOpenWithRetry('Anthropic Claude Opus 4.5'))
  expect(mocks.pickerRetries).toContainEqual(['owner-1', 'omp', true])
})

it('omits contradictory available-after-session-start copy when catalog fails without a saved default model', async () => {
  mocks.modelCatalogImpl = () => Promise.reject(new Error('remote host unreachable'))
  render(<TestModelPicker agent="omp" sessionId="s-no-default" />)
  await flush(50)
  const trigger = screen.getByRole('button')
  expect(trigger.getAttribute('aria-disabled')).toBeNull()
  fireEvent.click(trigger)
  expect(screen.getByRole('status').textContent).toMatch(/retry|load/i)
  expect(screen.queryByText(/available after the session starts/i)).toBeNull()
})

it('hides the catalog failure banner in harness switcher when viewing another agent tab', async () => {
  mocks.switcherReleased = true
  mocks.modelCatalogImpl = () => Promise.reject(new Error('remote host unreachable'))
  render(
    <TestModelPicker
      agent="omp"
      sessionId="s-sw-tab"
      savedDefaultModel="anthropic/claude-opus-4-5"
      harnessSwitch={switcher([
        switcherEntry('omp', 'OMP'),
        switcherEntry('claude', 'Claude', {
          catalog: {
            origin: 'probe',
            fetchedAt: 1,
            models: [{ id: 'claude-sonnet-4-5', label: 'Sonnet 4.5', isDefault: true, efforts: [] }]
          },
          catalogRead: 'settled'
        })
      ])}
    />
  )
  await flush(50)
  expectFallbackOpenWithRetry('Anthropic Claude Opus 4.5')
  fireEvent.click(screen.getByRole('tab', { name: /claude/i }))
  expect(screen.queryByRole('status')).toBeNull()
  fireEvent.click(screen.getByRole('tab', { name: /omp/i }))
  expect(screen.getByRole('status')).toBeTruthy()
})
