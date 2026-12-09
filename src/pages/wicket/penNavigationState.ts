import type { WicketSharedNavState } from './wicketNavTypes'

export function needsStandardPenSelection(state: WicketSharedNavState): boolean {
  return (state.additionalPenStreetMode === 'standard' && state.additionalPenStreetMaterialItemId == null)
    || (state.additionalPenYardMode === 'standard' && state.additionalPenYardMaterialItemId == null)
}
