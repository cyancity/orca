import { DndContext } from '@dnd-kit/core'
import { defineFixture } from '../../../../component-fixtures/component-fixture'
import { stubBots } from '../../../../component-fixtures/fixture-bots'
import { setBotHostListing } from '@/lib/bot-catalog-snapshot'
import type { AgentStatusEntry } from '../../../../../../shared/agent-status/contracts/agent-status-types'
import type { Bot } from '../../../../../../shared/bot-types'
import type { Tab } from '../../../../../../shared/workspace-layout/tab-groups/tab-types'
import TabBar from '../../../tab-bar/TabBar'
import { NativeChatMessageList } from '../../NativeChatMessageList'
import type { NativeChatLiveSession } from '../../session/terminal/read/native-chat-live-session-contract'
import type { AgentPaneThread } from '../../../activity/threads/activity-thread-types'
import { AgentNeedsYouBeaconView } from './AgentNeedsYouBeacon'
import type { AgentNeedsYouItem } from './agent-needs-you-beacon'

const WORKSPACE = 'folder:fixture-beacon'
const noop = (): void => {}

const TAB: Tab & { contentType: 'agent-session' } = {
  id: 'fixture-beacon-tab',
  entityId: 'fixture-beacon-session',
  worktreeId: WORKSPACE,
  executionHostId: 'local',
  groupId: 'fixture-beacon-group',
  contentType: 'agent-session',
  agentSessionAgent: 'claude',
  label: 'Implement top-center beacon',
  customLabel: 'Implement top-center beacon',
  color: null,
  sortOrder: 0,
  createdAt: 1,
  isPinned: false
}

const SESSION: NativeChatLiveSession = {
  agent: 'claude',
  sessionId: TAB.entityId,
  status: 'ready',
  readPhase: 'ready',
  messages: [
    {
      id: 'm1',
      role: 'user',
      source: 'transcript',
      timestamp: null,
      blocks: [
        {
          type: 'text',
          text: 'Check whether any background agents are waiting on my input.'
        }
      ]
    },
    {
      id: 'm2',
      role: 'assistant',
      source: 'transcript',
      timestamp: null,
      blocks: [
        {
          type: 'text',
          text: 'The top-center beacon surfaces every waiting agent and bot item without covering the tab bar, titlebar controls, or message stream.'
        }
      ]
    }
  ],
  hasMore: false,
  loadingEarlier: false,
  olderHistoryGeneration: 0,
  loadEarlier: async () => 'applied'
}

function makeFixtureThread(
  paneKey: string,
  title: string,
  agentType: 'claude' | 'codex'
): AgentPaneThread {
  const entry: AgentStatusEntry = {
    state: 'waiting',
    prompt: 'Approve command?',
    updatedAt: 2_000,
    stateStartedAt: 1_500,
    agentType,
    paneKey,
    terminalTitle: agentType,
    stateHistory: []
  }
  return {
    paneKey,
    paneTitle: title,
    worktree: {
      id: `wt-${paneKey}`,
      repoId: 'repo-1',
      path: `/tmp/${paneKey}`,
      head: 'abc123',
      branch: `refs/heads/${paneKey}`,
      isBare: false,
      isMainWorktree: false,
      displayName: paneKey,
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
      title,
      customTitle: null,
      color: null,
      sortOrder: 0,
      createdAt: 1_000
    },
    agentType,
    currentAgentState: 'waiting',
    currentAgentEntry: entry,
    paneEntry: entry,
    responsePreview: 'Needs approval to run migration',
    latestTimestamp: 2_000,
    latestEvent: null,
    events: [],
    unread: true
  }
}

const SAMPLE_BOT: Bot = {
  id: 'fixture-triage-bot',
  name: 'Triage Bot',
  hostId: 'local',
  folder: 'fixture-triage-bot',
  folderWorkspaceId: 'fixture-triage-bot',
  agent: 'claude',
  avatar: null,
  paused: false,
  notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
  members: [],
  slack: null,
  linear: null,
  github: null,
  chatSessionId: 'fixture-triage-home',
  createdAt: 1,
  updatedAt: 2_500
}

const SINGLE_ITEM: AgentNeedsYouItem = {
  kind: 'agent',
  key: 'agent:tab-1:leaf-1',
  at: 4_000,
  title: 'Auth middleware refactor',
  detail: 'Waiting for input · Approve running integration test suite?',
  status: 'waiting',
  agentType: 'claude',
  thread: makeFixtureThread('tab-1:leaf-1', 'Auth middleware refactor', 'claude'),
  bot: null
}

const MULTIPLE_ITEMS: AgentNeedsYouItem[] = [
  SINGLE_ITEM,
  {
    kind: 'agent',
    key: 'agent:tab-2:leaf-1',
    at: 3_500,
    title: 'API rate limiter',
    detail: 'Blocked · Confirm Redis fallback threshold',
    status: 'blocked',
    agentType: 'codex',
    thread: makeFixtureThread('tab-2:leaf-1', 'API rate limiter', 'codex'),
    bot: null
  },
  {
    kind: 'bot-items',
    key: 'bot:local:fixture-triage-bot',
    at: 3_000,
    title: 'Triage Bot',
    detail: '2 items need you',
    count: 2,
    bot: SAMPLE_BOT
  }
]

function BeaconChatScene({
  items,
  totalCount
}: {
  items: readonly AgentNeedsYouItem[]
  totalCount: number
}): React.JSX.Element {
  return (
    <div style={{ width: 680 }}>
      <DndContext>
        <div className="@container/tab-strip h-9 bg-card border-b border-border">
          <TabBar
            tabs={[]}
            agentSessionTabs={[TAB]}
            activeTabId={TAB.id}
            activeTabType="agent-session"
            worktreeId={WORKSPACE}
            groupId={TAB.groupId}
            expandedPaneByTabId={{}}
            showAgentLaunchItems={false}
            onActivate={noop}
            onActivateAgentSession={noop}
            onClose={noop}
            onCloseOthers={noop}
            onCloseToRight={noop}
            onCloseToLeft={noop}
            onNewTerminalTab={noop}
            onNewBrowserTab={noop}
            onSetCustomTitle={noop}
            onSetTabColor={noop}
            onTogglePaneExpand={noop}
          />
        </div>
      </DndContext>
      <div className="native-chat-appearance relative flex h-80 flex-col bg-chat-pane ring-1 ring-border">
        <div className="pane-title-bar z-20" data-chromeless="" data-active-pane="">
          <div data-native-chat-top-center="">
            <AgentNeedsYouBeaconView
              items={items}
              totalCount={totalCount}
              currentAgent="claude"
              onSelectItem={noop}
              onOpenActivity={noop}
            />
          </div>
        </div>
        <NativeChatMessageList session={SESSION} isWorking={false} expandSignal={false} />
      </div>
    </div>
  )
}

const SHARED_STORE = {
  workspaceSessionReady: true,
  unifiedTabsByWorktree: { [WORKSPACE]: [TAB] },
  groupsByWorktree: {
    [WORKSPACE]: [
      { id: TAB.groupId, worktreeId: WORKSPACE, activeTabId: TAB.id, tabOrder: [TAB.id] }
    ]
  },
  activeGroupIdByWorktree: { [WORKSPACE]: TAB.groupId },
  layoutByWorktree: { [WORKSPACE]: { type: 'leaf' as const, groupId: TAB.groupId } }
}

function setupFixtureBots(): void {
  setBotHostListing({
    hosts: [{ hostId: 'local', state: 'live' }],
    updateNeeded: []
  })
  stubBots([SAMPLE_BOT])
}

export const idleZero = defineFixture({
  width: 712,
  store: SHARED_STORE,
  setup: setupFixtureBots,
  render: () => <BeaconChatScene items={[]} totalCount={0} />
})

export const needsYouSingle = defineFixture({
  width: 712,
  store: SHARED_STORE,
  setup: setupFixtureBots,
  render: () => <BeaconChatScene items={[SINGLE_ITEM]} totalCount={1} />
})

export const needsYouMultipleOpen = defineFixture({
  width: 712,
  store: SHARED_STORE,
  setup: setupFixtureBots,
  render: () => <BeaconChatScene items={MULTIPLE_ITEMS} totalCount={4} />,
  interact: (frame) => {
    frame.querySelector<HTMLButtonElement>('[data-agent-needs-you-beacon]')?.click()
  }
})
