import { memo, useMemo, useState, useSyncExternalStore } from 'react'
import { ArrowUpRight, CircleHelp, UserPlus } from 'lucide-react'
import { AgentTypeIcon } from '@/components/agent/icons/agent-type-icon'
import { AgentStateDot } from '@/components/agent/status/AgentStateDot'
import { BotAvatar } from '@/components/bots/BotAvatar'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { readBots, subscribeToBotChanges } from '@/lib/bot-catalog-snapshot'
import { selectBotsEnabled } from '@/lib/bots-enabled'
import { cn } from '@/lib/class-names'
import { useAppStore } from '@/store'
import type { AgentType } from '../../../../../../shared/agent-status/contracts/agent-status-types'
import type { Bot } from '../../../../../../shared/bot-types'
import { useActivityInboxBotSources } from '../../../activity/inbox/ActivityInboxBotRows'
import { useAllAgentPaneThreads } from '../../../activity/threads/use-agent-pane-threads'
import {
  activateAgentNeedsYouItem,
  collectAgentNeedsYouItems,
  formatNeedsYouBadgeCount,
  openNeedsYouActivityView,
  type AgentNeedsYouItem,
  type AgentNeedsYouSummary
} from './agent-needs-you-beacon'
import './agent-needs-you-beacon.css'

const NO_BOTS: readonly Bot[] = []
const EMPTY_SUMMARY: AgentNeedsYouSummary = { items: [], totalCount: 0 }

function BeaconAvatar({
  item,
  size = 'md',
  currentAgent,
  currentBot
}: {
  item: AgentNeedsYouItem | undefined
  size?: 'md' | 'sm'
  currentAgent?: AgentType | null
  currentBot?: Bot | null
}): React.JSX.Element {
  const boxClass = size === 'sm' ? 'size-5' : 'size-6'
  const iconSize = size === 'sm' ? 13 : 14
  const bot = item?.bot ?? (size === 'md' ? currentBot : null)
  if (bot) {
    return <BotAvatar bot={bot} className={cn(boxClass, 'rounded-full text-3xs')} />
  }
  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full bg-muted text-foreground',
        boxClass
      )}
    >
      {item?.kind === 'access' ? (
        <UserPlus className={size === 'sm' ? 'size-3' : 'size-3.5'} />
      ) : (
        <AgentTypeIcon
          agentType={item?.kind === 'agent' ? item.agentType : currentAgent}
          size={iconSize}
        />
      )}
    </span>
  )
}

function BeaconRowStatusGlyph({ item }: { item: AgentNeedsYouItem }): React.JSX.Element {
  if (item.kind === 'agent') {
    return <AgentStateDot state={item.status} size="sm" />
  }
  if (item.kind === 'access') {
    return <UserPlus className="size-3 shrink-0 text-agent-question" aria-hidden />
  }
  return <CircleHelp className="size-3 shrink-0 text-agent-question" aria-hidden />
}

export const AgentNeedsYouBeaconView = memo(function AgentNeedsYouBeaconView({
  items,
  totalCount,
  currentAgent,
  currentBot,
  hideWhenIdle = false,
  onSelectItem,
  onOpenActivity
}: {
  items: readonly AgentNeedsYouItem[]
  totalCount: number
  currentAgent?: AgentType | null
  currentBot?: Bot | null
  hideWhenIdle?: boolean
  onSelectItem: (item: AgentNeedsYouItem) => void
  onOpenActivity: () => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const badgeText = formatNeedsYouBadgeCount(totalCount)
  const hasNeedsYou = badgeText !== null
  const primaryItem = items[0]
  const singleTarget = items.length === 1 ? primaryItem : null
  const hiddenIdle = hideWhenIdle && !hasNeedsYou
  const popoverAvailable = !hiddenIdle && !singleTarget
  if (!popoverAvailable && open) {
    setOpen(false)
  }
  if (hiddenIdle) {
    return null
  }

  const ariaLabel = hasNeedsYou
    ? singleTarget
      ? t('nativeChat.needsYouBeacon.jumpSingle', '{{count}} needs you: jump to {{title}}', {
          count: totalCount,
          title: singleTarget.title
        })
      : t('nativeChat.needsYouBeacon.openList', '{{count}} needs you: show waiting agents', {
          count: totalCount
        })
    : t('nativeChat.needsYouBeacon.idle', 'No agents need you')

  const triggerInner = (
    <>
      <BeaconAvatar item={primaryItem} currentAgent={currentAgent} currentBot={currentBot} />
      {hasNeedsYou ? (
        <span
          aria-hidden
          data-agent-needs-you-badge=""
          className="inline-flex min-w-5 items-center justify-center rounded-full bg-agent-question/15 px-1.5 py-0.5 text-xs leading-none font-semibold tabular-nums text-agent-question-text"
        >
          {badgeText}
        </span>
      ) : null}
    </>
  )

  if (singleTarget) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            data-agent-needs-you-beacon=""
            data-has-needs-you="true"
            aria-label={ariaLabel}
            onClick={(event) => {
              event.stopPropagation()
              onSelectItem(singleTarget)
            }}
          >
            {triggerInner}
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom" sideOffset={6}>
          {t('nativeChat.needsYouBeacon.jumpTooltip', 'Jump to {{title}}', {
            title: singleTarget.title
          })}
        </TooltipContent>
      </Tooltip>
    )
  }

  return (
    <Popover open={popoverAvailable && open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-agent-needs-you-beacon=""
          data-has-needs-you={hasNeedsYou ? 'true' : 'false'}
          aria-label={ariaLabel}
          onClick={(event) => {
            event.stopPropagation()
          }}
        >
          {triggerInner}
        </button>
      </PopoverTrigger>
      <PopoverContent
        tone="menu"
        wheelScroll
        align="center"
        side="bottom"
        sideOffset={8}
        data-agent-needs-you-popover=""
        className="w-72"
        onClick={(event) => {
          event.stopPropagation()
        }}
      >
        <div className="p-1.5">
          {items.length === 0 ? (
            <div className="flex items-center justify-between gap-2 px-2 py-1.5">
              <span className="text-xs text-muted-foreground">
                {t('nativeChat.needsYouBeacon.empty', 'Nothing needs you right now')}
              </span>
              <button
                type="button"
                className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => {
                  setOpen(false)
                  onOpenActivity()
                }}
              >
                <span>{t('nativeChat.needsYouBeacon.viewActivity', 'Activity')}</span>
                <ArrowUpRight className="size-3" aria-hidden />
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-0.5">
              <div className="px-2 py-1">
                <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {t('nativeChat.needsYouBeacon.heading', 'Needs you')}
                </span>
              </div>
              <div
                role="list"
                className="scrollbar-sleek flex max-h-72 flex-col gap-0.5 overflow-y-auto"
              >
                {items.map((item) => (
                  <div key={item.key} role="listitem">
                    <button
                      type="button"
                      data-agent-needs-you-item={item.key}
                      className={cn(
                        'flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left transition-colors',
                        'hover:bg-accent focus-visible:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring'
                      )}
                      onClick={() => {
                        setOpen(false)
                        onSelectItem(item)
                      }}
                    >
                      <span className="mt-0.5 shrink-0">
                        <BeaconAvatar item={item} size="sm" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-1.5">
                          <span className="truncate text-sm font-medium text-foreground">
                            {item.title}
                          </span>
                          {item.kind === 'bot-items' && item.count > 1 ? (
                            <span className="shrink-0 rounded-full bg-agent-question/15 px-1.5 py-0.5 text-3xs leading-none font-semibold tabular-nums text-agent-question-text">
                              {formatNeedsYouBadgeCount(item.count)}
                            </span>
                          ) : null}
                        </span>
                        <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                          <BeaconRowStatusGlyph item={item} />
                          <span className="truncate">{item.detail}</span>
                        </span>
                      </span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
})

export function AgentNeedsYouBeacon({
  currentAgent,
  currentBot,
  hideWhenIdle = false
}: {
  currentAgent?: AgentType | null
  currentBot?: Bot | null
  hideWhenIdle?: boolean
}): React.JSX.Element | null {
  const t = useTranslate()
  const { allThreads } = useAllAgentPaneThreads({ badgeOnly: true })
  const allBots = useSyncExternalStore(subscribeToBotChanges, readBots)
  const botsEnabled = useAppStore(selectBotsEnabled)
  const bots = botsEnabled ? allBots : NO_BOTS
  const { bots: botCounts, requests: accessRequests } = useActivityInboxBotSources()

  const summary = useMemo(() => {
    if (allThreads.length === 0 && botCounts.length === 0 && accessRequests.length === 0) {
      return EMPTY_SUMMARY
    }
    const next = collectAgentNeedsYouItems({
      threads: allThreads,
      bots,
      botCounts,
      accessRequests,
      state: useAppStore.getState(),
      t
    })
    return next.totalCount === 0 ? EMPTY_SUMMARY : next
  }, [allThreads, bots, botCounts, accessRequests, t])

  return (
    <AgentNeedsYouBeaconView
      items={summary.items}
      totalCount={summary.totalCount}
      currentAgent={currentAgent}
      currentBot={currentBot}
      hideWhenIdle={hideWhenIdle}
      onSelectItem={activateAgentNeedsYouItem}
      onOpenActivity={openNeedsYouActivityView}
    />
  )
}
