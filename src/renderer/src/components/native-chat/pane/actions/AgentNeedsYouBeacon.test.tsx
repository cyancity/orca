// @vitest-environment happy-dom
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { AgentStatusEntry } from '../../../../../../shared/agent-status/contracts/agent-status-types'
import type { Bot } from '../../../../../../shared/bot-types'
import type { AgentPaneThread } from '../../../activity/threads/activity-thread-types'
import { AgentNeedsYouBeaconView } from './AgentNeedsYouBeacon'
import type { AgentNeedsYouItem } from './agent-needs-you-beacon'

afterEach(() => {
  cleanup()
})

function makeThread(
  paneKey: string,
  state: AgentPaneThread['currentAgentState'],
  overrides: Partial<AgentPaneThread> = {}
): AgentPaneThread {
  const entry: AgentStatusEntry = {
    state: state === 'waiting' || state === 'blocked' ? state : 'working',
    prompt: 'Need your approval',
    updatedAt: 2_000,
    stateStartedAt: 1_500,
    agentType: 'claude',
    paneKey,
    terminalTitle: 'claude',
    stateHistory: []
  }
  return {
    paneKey,
    paneTitle: `Task ${paneKey}`,
    worktree: {
      id: `wt-${paneKey}`,
      repoId: 'repo-1',
      path: `/tmp/${paneKey}`,
      head: 'abc123',
      branch: `refs/heads/${paneKey}`,
      isBare: false,
      isMainWorktree: false,
      displayName: `branch-${paneKey}`,
      comment: '',
      linkedIssue: null,
      linkedLinearIssue: null,
      linkedPR: null,
      isArchived: false,
      isUnread: false,
      isPinned: false,
      sortOrder: 0,
      lastActivityAt: 2_000
    },
    repo: null,
    tab: {
      id: `tab-${paneKey}`,
      ptyId: null,
      worktreeId: `wt-${paneKey}`,
      title: `Task ${paneKey}`,
      customTitle: null,
      color: null,
      sortOrder: 0,
      createdAt: 1_000
    },
    agentType: 'claude',
    currentAgentState: state,
    currentAgentEntry: state ? entry : null,
    paneEntry: entry,
    responsePreview: 'Approve running pnpm check:changed?',
    latestTimestamp: 2_000,
    latestEvent: null,
    events: [],
    unread: true,
    ...overrides
  }
}

function makeBot(id: string, name: string, updatedAt = 2_500): Bot {
  return {
    id,
    name,
    hostId: 'local',
    folder: id,
    folderWorkspaceId: id,
    agent: 'claude',
    avatar: null,
    paused: false,
    notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
    members: [],
    slack: null,
    linear: null,
    github: null,
    chatSessionId: `${id}-home`,
    createdAt: 1_000,
    updatedAt
  }
}

describe('AgentNeedsYouBeaconView', () => {
  it('hides the count badge at 0 and opens the empty popover with Activity jump', () => {
    const onSelectItem = vi.fn()
    const onOpenActivity = vi.fn()
    const { container, getByRole } = render(
      <TooltipProvider>
        <AgentNeedsYouBeaconView
          items={[]}
          totalCount={0}
          currentAgent="claude"
          onSelectItem={onSelectItem}
          onOpenActivity={onOpenActivity}
        />
      </TooltipProvider>
    )

    const trigger = container.querySelector<HTMLButtonElement>('[data-agent-needs-you-beacon]')!
    expect(trigger).not.toBeNull()
    expect(trigger.dataset.hasNeedsYou).toBe('false')
    expect(container.querySelector('[data-agent-needs-you-badge]')).toBeNull()
    expect(trigger.getAttribute('aria-label')).toContain('No agents need you')

    fireEvent.click(trigger)
    const activityBtn = getByRole('button', { name: 'Activity' })
    fireEvent.click(activityBtn)
    expect(onOpenActivity).toHaveBeenCalledTimes(1)
    expect(onSelectItem).not.toHaveBeenCalled()
  })

  it('shows the count badge and jumps directly when a single item needs you', () => {
    const onSelectItem = vi.fn()
    const thread = makeThread('t1:l1', 'waiting')
    const singleItem: AgentNeedsYouItem = {
      kind: 'agent',
      key: 'agent:t1:l1',
      at: 2_000,
      title: 'Fix auth middleware',
      detail: 'Waiting for input · repo-auth',
      status: 'waiting',
      agentType: 'claude',
      thread,
      bot: null
    }

    const { container } = render(
      <TooltipProvider>
        <AgentNeedsYouBeaconView
          items={[singleItem]}
          totalCount={1}
          onSelectItem={onSelectItem}
          onOpenActivity={vi.fn()}
        />
      </TooltipProvider>
    )

    const trigger = container.querySelector<HTMLButtonElement>('[data-agent-needs-you-beacon]')!
    const badge = container.querySelector<HTMLElement>('[data-agent-needs-you-badge]')!
    expect(badge.textContent).toBe('1')
    expect(trigger.getAttribute('aria-label')).toContain('Fix auth middleware')

    fireEvent.click(trigger)
    expect(onSelectItem).toHaveBeenCalledTimes(1)
    expect(onSelectItem).toHaveBeenCalledWith(singleItem)
  })

  it('opens a popover list when multiple items need you and jumps to the chosen item', () => {
    const onSelectItem = vi.fn()
    const first: AgentNeedsYouItem = {
      kind: 'agent',
      key: 'agent:t1:l1',
      at: 4_000,
      title: 'Refactor parser',
      detail: 'Waiting for input · core',
      status: 'waiting',
      agentType: 'claude',
      thread: makeThread('t1:l1', 'waiting'),
      bot: null
    }
    const second: AgentNeedsYouItem = {
      kind: 'bot-items',
      key: 'bot:local:bot-1',
      at: 3_000,
      title: 'Release Bot',
      detail: '2 items need you',
      count: 2,
      bot: makeBot('bot-1', 'Release Bot')
    }

    const { container } = render(
      <TooltipProvider>
        <AgentNeedsYouBeaconView
          items={[first, second]}
          totalCount={3}
          onSelectItem={onSelectItem}
          onOpenActivity={vi.fn()}
        />
      </TooltipProvider>
    )

    const trigger = container.querySelector<HTMLButtonElement>('[data-agent-needs-you-beacon]')!
    const badge = container.querySelector<HTMLElement>('[data-agent-needs-you-badge]')!
    expect(badge.textContent).toBe('3')

    fireEvent.click(trigger)
    expect(onSelectItem).not.toHaveBeenCalled()

    const secondRow = document.querySelector<HTMLButtonElement>(
      '[data-agent-needs-you-item="bot:local:bot-1"]'
    )!
    expect(secondRow).not.toBeNull()
    fireEvent.click(secondRow)

    expect(onSelectItem).toHaveBeenCalledTimes(1)
    expect(onSelectItem).toHaveBeenCalledWith(second)
  })
})
