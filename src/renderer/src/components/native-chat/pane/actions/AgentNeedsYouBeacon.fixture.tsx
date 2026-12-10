import { useRef } from 'react'
import { DndContext } from '@dnd-kit/core'
import { Settings2, SquareSplitVertical } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useDocumentDarkTheme } from '@/hooks/theme/use-document-dark-theme'
import { defineFixture } from '../../../../component-fixtures/component-fixture'
import { stubBots } from '../../../../component-fixtures/fixture-bots'
import { setBotHostListing } from '@/lib/bot-catalog-snapshot'
import type { HostAccessRequest } from '@/lib/bot-access-requests'
import type { AgentStatusEntry } from '../../../../../../shared/agent-status/contracts/agent-status-types'
import type { Bot } from '../../../../../../shared/bot-types'
import type { Tab } from '../../../../../../shared/workspace-layout/tab-groups/tab-types'
import { BotHomeBanner } from '../../../bots/home-chat/BotHomeBanner'
import TabBar from '../../../tab-bar/TabBar'
import { NativeChatMessageList } from '../../NativeChatMessageList'
import type { NativeChatLiveSession } from '../../session/terminal/read/native-chat-live-session-contract'
import { NativeChatFindBar } from '../../viewport/find/NativeChatFindBar'
import type { NativeChatFind } from '../../viewport/find/use-native-chat-find'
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

const textMessage = (id: string, role: 'user' | 'assistant', text: string) => ({
  id,
  role,
  source: 'transcript' as const,
  timestamp: null,
  blocks: [{ type: 'text' as const, text }]
})

const SESSION: NativeChatLiveSession = {
  agent: 'claude',
  sessionId: TAB.entityId,
  status: 'ready',
  readPhase: 'ready',
  messages: [
    textMessage('m1', 'user', 'Check whether any background agents are waiting on my input.'),
    textMessage(
      'm2',
      'assistant',
      'The top-center beacon surfaces every waiting agent and bot item without covering the tab bar, titlebar controls, or message stream.'
    )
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

const RELEASE_BOT: Bot = {
  ...SAMPLE_BOT,
  id: 'fixture-release-bot',
  name: 'Release Coordination Bot',
  folder: 'fixture-release-bot',
  folderWorkspaceId: 'fixture-release-bot',
  chatSessionId: 'fixture-release-home',
  updatedAt: 2_900
}

const SAMPLE_ACCESS_REQUEST: HostAccessRequest = {
  requestId: 'fixture-req-1',
  hostId: 'local',
  botId: SAMPLE_BOT.id,
  source: 'slack',
  workspaceId: 'ws-1',
  workspaceName: 'Engineering',
  requester: { id: 'u1', handle: 'alice', name: 'Alice', detail: 'alice@example.com' },
  createdAt: 3_200,
  expiresAt: 9_999_999_999_999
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

const BOT_NEEDS_YOU_ITEMS: AgentNeedsYouItem[] = [
  {
    kind: 'bot-items',
    key: 'bot:local:fixture-triage-bot',
    at: 4_200,
    title: SAMPLE_BOT.name,
    detail: '3 items need you',
    count: 3,
    bot: SAMPLE_BOT
  },
  {
    kind: 'access',
    key: 'access:local:fixture-req-1',
    at: 3_200,
    title: SAMPLE_BOT.name,
    detail: 'Alice asked for access',
    request: SAMPLE_ACCESS_REQUEST,
    bot: SAMPLE_BOT
  },
  {
    kind: 'agent',
    key: 'agent:tab-bot:leaf-1',
    at: 2_900,
    title: RELEASE_BOT.name,
    detail: 'Waiting for input · Confirm release tag v1.5.0?',
    status: 'waiting',
    agentType: 'claude',
    thread: makeFixtureThread('tab-bot:leaf-1', 'Release tag approval', 'claude'),
    bot: RELEASE_BOT
  }
]

function FixtureFindBar({
  rootRef
}: {
  rootRef: React.RefObject<HTMLDivElement | null>
}): React.JSX.Element {
  const barRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const find: NativeChatFind = {
    isOpen: true,
    query: 'beacon',
    setQuery: noop,
    close: noop,
    open: undefined,
    onKeyDownCapture: noop,
    rootRef,
    barRef,
    inputRef,
    takeOpenFocus: () => false,
    revealMatch: noop,
    revealRow: () => false
  }
  return <NativeChatFindBar find={find} isVisible />
}

function BeaconChatScene({
  items,
  totalCount,
  paneWidth = 680,
  showFindBar = false,
  showBotBanner = false,
  showPaneActions = false,
  currentBot = null
}: {
  items: readonly AgentNeedsYouItem[]
  totalCount: number
  paneWidth?: number
  showFindBar?: boolean
  showBotBanner?: boolean
  showPaneActions?: boolean
  currentBot?: Bot | null
}): React.JSX.Element {
  const chatRootRef = useRef<HTMLDivElement | null>(null)
  const documentDark = useDocumentDarkTheme()
  return (
    <div style={{ width: paneWidth }}>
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
      <div
        ref={chatRootRef}
        data-native-chat-root=""
        className="native-chat-appearance relative flex h-80 flex-col bg-chat-pane ring-1 ring-border"
      >
        <div
          className="pane-title-bar z-20"
          data-chromeless=""
          data-active-pane=""
          data-pane-title-surface={documentDark ? 'dark' : 'light'}
        >
          <div data-native-chat-top-center="">
            {showBotBanner ? <BotHomeBanner bot={RELEASE_BOT} opensPage={false} /> : null}
            <AgentNeedsYouBeaconView
              items={items}
              totalCount={totalCount}
              currentAgent="claude"
              currentBot={currentBot}
              onSelectItem={noop}
              onOpenActivity={noop}
            />
          </div>
          {showPaneActions ? (
            <div className="pane-title-actions ml-auto flex shrink-0 items-center gap-0">
              <Button type="button" variant="pane-title" size="icon-xs" aria-label="Split Right">
                <SquareSplitVertical className="size-3" />
              </Button>
              <Button type="button" variant="pane-title" size="icon-xs" aria-label="Chat settings">
                <Settings2 className="size-3" />
              </Button>
            </div>
          ) : null}
        </div>
        {showFindBar ? <FixtureFindBar rootRef={chatRootRef} /> : null}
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
  stubBots([SAMPLE_BOT, RELEASE_BOT])
}

function openBeaconPopover(frame: HTMLElement): void {
  frame.querySelector<HTMLButtonElement>('[data-agent-needs-you-beacon]')?.click()
}

function beaconFixture(
  props: Parameters<typeof BeaconChatScene>[0],
  interact?: (frame: HTMLElement) => void
) {
  return defineFixture({
    width: (props.paneWidth ?? 680) + 32,
    store: SHARED_STORE,
    setup: setupFixtureBots,
    render: () => <BeaconChatScene {...props} />,
    interact
  })
}

export const idleZero = beaconFixture({ items: [], totalCount: 0 })

export const needsYouSingle = beaconFixture({ items: [SINGLE_ITEM], totalCount: 1 })

export const needsYouMultipleOpen = beaconFixture(
  { items: MULTIPLE_ITEMS, totalCount: 4 },
  openBeaconPopover
)

export const botNeedsYouOpen = beaconFixture(
  { items: BOT_NEEDS_YOU_ITEMS, totalCount: 5, currentBot: SAMPLE_BOT, showPaneActions: true },
  openBeaconPopover
)

export const withFindBar = beaconFixture({
  items: MULTIPLE_ITEMS,
  totalCount: 4,
  showFindBar: true,
  showPaneActions: true
})

export const narrowPane = beaconFixture({
  items: MULTIPLE_ITEMS,
  totalCount: 4,
  paneWidth: 320,
  showBotBanner: true,
  showPaneActions: true
})

export const narrowHiddenBelow220 = beaconFixture(
  { items: MULTIPLE_ITEMS, totalCount: 4, paneWidth: 210, showPaneActions: true },
  (frame) => {
    const beacon = frame.querySelector<HTMLElement>('[data-agent-needs-you-beacon]')
    if (!beacon || getComputedStyle(beacon).display !== 'none') {
      throw new Error('Expected beacon to be hidden at 210px pane width')
    }
  }
)
