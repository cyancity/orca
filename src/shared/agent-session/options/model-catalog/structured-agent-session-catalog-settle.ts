import type { StructuredAgentSessionOptionState } from '../structured-agent-session-options'

/** A missing/failed/old-host list enables built-in controls but names no model until a host/session list does. */
export function settleStructuredAgentSessionBuiltinCatalog(
  state: StructuredAgentSessionOptionState,
  listingInProgress = state.listingInProgress,
  catalogLoadFailed?: boolean
): StructuredAgentSessionOptionState {
  const catalogSource =
    state.catalogSource === 'seed' && !listingInProgress ? 'builtin' : state.catalogSource
  const hasModels = (state.catalog?.models.length ?? 0) > 0
  const nextFailed =
    catalogLoadFailed === undefined
      ? state.catalogLoadFailed
      : catalogLoadFailed && !listingInProgress && !hasModels && !state.catalogSignedOut
        ? true
        : undefined
  return catalogSource === state.catalogSource &&
    state.listingInProgress === listingInProgress &&
    state.catalogLoadFailed === nextFailed
    ? state
    : { ...state, catalogSource, listingInProgress, catalogLoadFailed: nextFailed }
}
