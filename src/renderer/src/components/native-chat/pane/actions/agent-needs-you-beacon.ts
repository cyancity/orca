import { reviewAccessRequest, type HostAccessRequest } from '@/lib/bot-access-requests'
import type { Translate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import type { AppState } from '@/store/types'
import type { AgentListStatus } from '../../../../../../shared/agent-status/presentation/agent-list-status'
import type { Bot } from '../../../../../../shared/bot-types'
import { resolveProgramStatusPresentation } from '../../../../../../shared/program-status/presentation'
import { isActivityInboxToDo, type ActivityInboxBot } from '../../../activity/inbox/activity-inbox'
import { botOfWorkspace } from '../../../activity/inbox/activity-inbox-bot-workspace'
import { botItemForChat } from '../../../activity/inbox/activity-inbox-chat-item'
import { createActivityThreadActions } from '../../../activity/thread-list/activity-thread-actions'
import {
  activityThreadRowCopy,
  activityThreadStatusId,
  threadAgentStateLabel
} from '../../../activity/threads/activity-thread-presentation'
import type { AgentPaneThread } from '../../../activity/threads/activity-thread-types'
import { openBotHomePanelFromSidebar } from '../../../bots/BotRow'
import { findBotByWorkspace } from '../../../bots/bot-workspace'
import { openBotItem } from '../../../bots/items/bot-item-open'
import { botItemsLastRead } from '../../../bots/items/use-bot-items'

export type AgentNeedsYouItem =
  | {
      kind: 'agent'
      key: string
      at: number
      title: string
      detail: string
      status: AgentListStatus
      agentType: AgentPaneThread['agentType']
      thread: AgentPaneThread
      bot: Bot | null
    }
  | {
      kind: 'bot-items'
      key: string
      at: number
      title: string
      detail: string
      count: number
      bot: Bot
    }
  | {
      kind: 'access'
      key: string
      at: number
      title: string
      detail: string
      request: HostAccessRequest
      bot: Bot | null
    }

export type AgentNeedsYouSummary = {
  items: AgentNeedsYouItem[]
  totalCount: number
}

const PLAIN_LINE_RE = /`|\*\*/g

function plainLine(line: string): string {
  return line.replace(PLAIN_LINE_RE, '')
}

function formatAgentNeedsYouDetail(
  thread: AgentPaneThread,
  stateLabel: string,
  statusLine: string,
  statusKind: ReturnType<typeof activityThreadRowCopy>['statusKind']
): string {
  const entry = thread.currentAgentEntry ?? thread.paneEntry
  const programPresentation = entry ? resolveProgramStatusPresentation(entry) : null
  const oscFallback =
    entry?.observation?.origin === 'osc' && !entry.toolName?.trim()
      ? (entry.toolInput?.trim() ?? '')
      : ''
  const rawDescription =
    statusKind !== 'state' && statusLine
      ? statusLine
      : (programPresentation?.message ?? programPresentation?.attention?.message ?? oscFallback)
  const description = rawDescription ? plainLine(rawDescription).trim() : ''
  if (!description || description.toLowerCase() === stateLabel.trim().toLowerCase()) {
    return stateLabel
  }
  return `${stateLabel} · ${description}`
}

export function formatNeedsYouBadgeCount(count: number): string | null {
  if (count <= 0) {
    return null
  }
  return count > 99 ? '99+' : String(count)
}

export function collectAgentNeedsYouItems({
  threads,
  bots,
  botCounts,
  accessRequests,
  state,
  t
}: {
  threads: readonly AgentPaneThread[]
  bots: readonly Bot[]
  botCounts: readonly ActivityInboxBot[]
  accessRequests: readonly HostAccessRequest[]
  state: AppState
  t: Translate
}): AgentNeedsYouSummary {
  const items: AgentNeedsYouItem[] = []
  let totalCount = 0

  for (const thread of threads) {
    if (!isActivityInboxToDo(thread)) {
      continue
    }
    const bot = bots.length > 0 ? botOfWorkspace(state, bots, thread.worktree) : null
    const { taskTitle, statusLine, statusKind } = activityThreadRowCopy(thread, t)
    const stateLabel = threadAgentStateLabel(thread, t)
    items.push({
      kind: 'agent',
      key: `agent:${thread.paneKey}`,
      at: thread.latestTimestamp,
      title: bot ? bot.name : taskTitle,
      detail: formatAgentNeedsYouDetail(thread, stateLabel, statusLine, statusKind),
      status: activityThreadStatusId(thread),
      agentType: thread.agentType,
      thread,
      bot
    })
    totalCount += 1
  }

  for (const { bot, count } of botCounts) {
    if (count <= 0) {
      continue
    }
    items.push({
      kind: 'bot-items',
      key: `bot:${bot.hostId}:${bot.id}`,
      at: bot.updatedAt,
      title: bot.name,
      detail: t('nativeChat.needsYouBeacon.botItemsCount', '{{count}} items need you', {
        count,
        defaultValue_one: '{{count}} item needs you'
      }),
      count,
      bot
    })
    totalCount += count
  }

  for (const request of accessRequests) {
    const bot =
      bots.find(
        (candidate) => candidate.id === request.botId && candidate.hostId === request.hostId
      ) ?? null
    const requester = request.requester.name || request.requester.handle
    items.push({
      kind: 'access',
      key: `access:${request.hostId}:${request.requestId}`,
      at: request.createdAt,
      title: bot?.name ?? requester,
      detail: t('activityInbox.accessRequest', '{{name}} asked for access', { name: requester }),
      request,
      bot
    })
    totalCount += 1
  }

  items.sort((a, b) => b.at - a.at || a.key.localeCompare(b.key))
  return { items, totalCount }
}

function showBotHomePanel(): void {
  const { setRightSidebarTab, setRightSidebarOpen } = useAppStore.getState()
  setRightSidebarTab('bot-activity')
  setRightSidebarOpen(true)
}

export function activateAgentNeedsYouItem(item: AgentNeedsYouItem): void {
  switch (item.kind) {
    case 'agent': {
      const store = useAppStore.getState()
      const actions = createActivityThreadActions({
        getMarkAllReadThreads: () => [],
        acknowledgeAgents: store.acknowledgeAgents,
        unacknowledgeAgents: store.unacknowledgeAgents
      })
      actions.selectThread(item.thread)
      if (
        item.bot &&
        findBotByWorkspace([item.bot], item.thread.worktree.id, item.thread.worktree.hostId) !==
          null
      ) {
        const botItem = botItemForChat(item.thread, botItemsLastRead(item.bot))
        if (botItem) {
          openBotItem(item.bot, botItem.uid)
        } else {
          showBotHomePanel()
        }
      }
      return
    }
    case 'bot-items': {
      openBotHomePanelFromSidebar(item.bot, () => {})
      return
    }
    case 'access': {
      reviewAccessRequest(item.request)
    }
  }
}

export function openNeedsYouActivityView(): void {
  useAppStore.getState().setActiveView('activity')
}
