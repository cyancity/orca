// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { AgentSessionModelCatalogResult } from '../../../../../../../shared/agent-session/agent-session-wire'
import type { AgentSessionOptionsResult } from '../../../../../../../shared/agent-session/options/protocol/agent-session-options-result'
import type { RuntimeClientTarget } from '../../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { TooltipProvider } from '../../../../ui/tooltip'

const mocks = vi.hoisted(
  (): {
    switcherReleased: boolean
    modelCatalogImpl: (params: Record<string, unknown>) => Promise<AgentSessionModelCatalogResult>
    optionsImpl: () => Promise<AgentSessionOptionsResult>
    catalogCalls: Record<string, unknown>[]
  } => ({
    switcherReleased: false,
    modelCatalogImpl: async () => ({ origin: 'unknown' }),
    optionsImpl: async () => ({
      models: [],
      modelsKnown: false,
      current: { defaulted: [], acceptedInputSources: {} }
    }),
    catalogCalls: []
  })
)

vi.mock(
  '../../../../../../../shared/agent-session/lifecycle/provider-switch/agent-session-provider-switch-release',
  () => ({ isAgentSessionProviderSwitchReleased: () => mocks.switcherReleased })
)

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
  agent: 'omp' | 'opencode'
  sessionId: string
  savedDefaultModel: string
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
  mocks.catalogCalls = []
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

it('shows saved default model and retries when remote modelCatalog rejects', async () => {
  mocks.modelCatalogImpl = () => Promise.reject(new Error('remote host unreachable'))
  render(
    <TestModelPicker agent="omp" sessionId="s-rej" savedDefaultModel="anthropic/claude-opus-4-5" />
  )
  await flush(50)
  const retry = expectFallbackOpenWithRetry('Anthropic Claude Opus 4.5')

  mocks.modelCatalogImpl = async () => ({
    origin: 'probe',
    fetchedAt: 10,
    models: [
      { id: 'anthropic/claude-opus-4-5', label: 'Claude Opus 4.5', isDefault: true, efforts: [] },
      {
        id: 'anthropic/claude-sonnet-4-5',
        label: 'Claude Sonnet 4.5',
        isDefault: false,
        efforts: []
      }
    ]
  })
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

it('shows saved default model and retry notice in harness switcher popover on failure', async () => {
  mocks.switcherReleased = true
  mocks.modelCatalogImpl = () => Promise.reject(new Error('remote host unreachable'))
  render(
    <TestModelPicker
      agent="omp"
      sessionId="s-sw"
      savedDefaultModel="anthropic/claude-opus-4-5"
      harnessSwitch={{
        activeAgent: 'omp',
        pendingSwitch: null,
        selectedAgent: 'omp',
        switching: false,
        target: REMOTE_TARGET,
        entries: [
          {
            agent: 'omp',
            label: 'OMP',
            rows: [],
            surfaces: ['chat'],
            defaultSurface: 'chat',
            terminal: {},
            structured: {},
            catalog: { origin: 'unknown' },
            catalogRead: 'failed'
          }
        ],
        switchTo: async () => true
      }}
    />
  )
  await flush(50)
  expectFallbackOpenWithRetry('Anthropic Claude Opus 4.5')
})
