import type { WicketSharedNavState } from './wicketNavTypes'

export function needsStandardPenCatalog(state: WicketSharedNavState): boolean {
  return state.additionalPenStreetMode === 'standard' || state.additionalPenYardMode === 'standard'
}

export function needsStandardPenSelection(state: WicketSharedNavState): boolean {
  return (state.additionalPenStreetMode === 'standard' && state.additionalPenStreetMaterialItemId == null)
    || (state.additionalPenYardMode === 'standard' && state.additionalPenYardMaterialItemId == null)
}
