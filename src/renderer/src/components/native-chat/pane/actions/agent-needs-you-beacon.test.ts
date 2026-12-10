// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import type { HostAccessRequest } from '@/lib/bot-access-requests'
import type { AgentStatusEntry } from '../../../../../../shared/agent-status/contracts/agent-status-types'
import type { Bot } from '../../../../../../shared/bot-types'
import type { AgentPaneThread } from '../../../activity/threads/activity-thread-types'
import {
  activateAgentNeedsYouItem,
  collectAgentNeedsYouItems,
  formatNeedsYouBadgeCount
} from './agent-needs-you-beacon'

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

describe('collectAgentNeedsYouItems and badge formatting', () => {
  it('hides the badge at 0 and caps display above 99', () => {
    expect(formatNeedsYouBadgeCount(0)).toBeNull()
    expect(formatNeedsYouBadgeCount(-1)).toBeNull()
    expect(formatNeedsYouBadgeCount(1)).toBe('1')
    expect(formatNeedsYouBadgeCount(99)).toBe('99')
    expect(formatNeedsYouBadgeCount(100)).toBe('99+')
  })

  it('includes live waiting/blocked agents, bots with Needs you items, and access requests while excluding working/child panes', () => {
    const waiting = makeThread('t1:l1', 'waiting', { latestTimestamp: 4_000 })
    const blocked = makeThread('t2:l1', 'blocked', { latestTimestamp: 2_000 })
    const working = makeThread('t3:l1', 'working', { latestTimestamp: 5_000 })
    const childWorker = makeThread('t4:l1', 'waiting', {
      latestTimestamp: 6_000,
      currentAgentEntry: {
        state: 'waiting',
        prompt: 'worker prompt',
        updatedAt: 6_000,
        stateStartedAt: 6_000,
        agentType: 'claude',
        paneKey: 't4:l1',
        terminalTitle: 'claude',
        stateHistory: [],
        orchestration: { taskId: 'task_1', dispatchId: 'ctx_1' }
      }
    })
    const bot = makeBot('bot-1', 'Release Bot', 3_000)
    const access: HostAccessRequest = {
      requestId: 'req-1',
      hostId: 'local',
      botId: bot.id,
      source: 'slack',
      workspaceId: 'ws-1',
      workspaceName: 'Engineering',
      requester: { id: 'u1', handle: 'alice', name: 'Alice', detail: 'alice@example.com' },
      createdAt: 3_500,
      expiresAt: 9_999_999_999_999
    }

    const summary = collectAgentNeedsYouItems({
      threads: [waiting, blocked, working, childWorker],
      bots: [bot],
      botCounts: [{ bot, count: 2 }],
      accessRequests: [access],
      state: useAppStore.getState(),
      t: translate
    })

    expect(summary.totalCount).toBe(5)
    expect(summary.items.map((item) => item.key)).toEqual([
      'agent:t1:l1',
      'access:local:req-1',
      'bot:local:bot-1',
      'agent:t2:l1'
    ])
  })

  it('does not open a local bot home panel for a colliding folder workspace id on another host', () => {
    const bot = makeBot('bot-1', 'Release Bot')
    const remoteThread = makeThread('t-remote:l1', 'waiting', {
      worktree: {
        ...makeThread('t-remote:l1', 'waiting').worktree,
        id: 'folder:bot-1',
        hostId: 'runtime:remote-1'
      }
    })
    const setRightSidebarTab = vi.fn()
    const setRightSidebarOpen = vi.fn()
    const prevTab = useAppStore.getState().setRightSidebarTab
    const prevOpen = useAppStore.getState().setRightSidebarOpen
    useAppStore.setState({ setRightSidebarTab, setRightSidebarOpen })
    try {
      activateAgentNeedsYouItem({
        kind: 'agent',
        key: 'agent:t-remote:l1',
        at: 2_000,
        title: bot.name,
        detail: 'Waiting for input',
        status: 'waiting',
        agentType: 'claude',
        thread: remoteThread,
        bot
      })
      expect(setRightSidebarTab).not.toHaveBeenCalled()
      expect(setRightSidebarOpen).not.toHaveBeenCalled()
    } finally {
      useAppStore.setState({ setRightSidebarTab: prevTab, setRightSidebarOpen: prevOpen })
    }
  })
})
