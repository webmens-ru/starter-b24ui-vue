import { additionalPenModeHasNote } from '../../components/wicket/additionalPenModes'
import type { WicketSharedNavState } from './wicketNavTypes'

export function needsStandardPenSelection(state: WicketSharedNavState): boolean {
  return (state.additionalPenStreetMode === 'standard' && state.additionalPenStreetMaterialItemId == null)
    || (state.additionalPenYardMode === 'standard' && state.additionalPenYardMaterialItemId == null)
}

export function hasMissingPenNote(state: WicketSharedNavState): boolean {
  return (additionalPenModeHasNote(state.additionalPenStreetMode ?? null) && !state.additionalPenStreetNote?.trim())
    || (additionalPenModeHasNote(state.additionalPenYardMode ?? null) && !state.additionalPenYardNote?.trim())
}
