import type { ParticipantRole } from '../../app/participantRoles'
import { isFillingOrientation } from '../../app/fillingOrientations'
import type { CoverStripDraft } from '../../components/wicket/coverStripState'
import type { AdditionalPenMode } from '../../components/wicket/additionalPenModes'
/**
 * Общее состояние для ветвления маршрутов всех типов калиток.
 */
export interface WicketSharedNavState {
  lamelConcaveSideSelectable?: boolean
  hasFenceEdges?: boolean
  fillingNeedsRecalculation?: boolean
  coverStripDrafts?: CoverStripDraft[]
  modelId: string
  providesMaterial?: string | null
  materialFacadeGlob: string | null
  fillSide: number | null | ''
  materialYardGlob: string | null
  isThereLock: number | null
  providesLock: string
  doesPaintingFrameCode?: ParticipantRole | null
  availableSections: string[]
  additionalPenStreetMode?: AdditionalPenMode | null
  additionalPenYardMode?: AdditionalPenMode | null
  additionalPenStreetNote?: string
  additionalPenYardNote?: string
  additionalPenStreetMaterialItemId?: number | null
  additionalPenYardMaterialItemId?: number | null
  layingFacadeCode?: 'butt' | 'gap' | null
  facadeButtTrimCode?: 'none' | 'both' | 'single' | null
  yardButtTrimCode?: 'none' | 'both' | 'single' | null
  facadeButtTrimSide?: 'hinge' | 'lock' | 'top' | 'bottom' | null
  yardButtTrimSide?: 'hinge' | 'lock' | 'top' | 'bottom' | null
  facadeButtTrim?: { mode: string } | null
  yardButtTrim?: { mode: string } | null
  yardTrimCode?: 'none' | 'edge' | null
  layingYardCode?: 'butt' | 'gap' | null
  gapName?: number | null
  gapYardMm?: number | null
  thicknessFacade?: string | number
  thicknessYard?: string | number
  idFacade?: string | number | null
  idYard?: string | number | null
  lockSetId?: number | null
  widthProyema?: string | number
  heightProyema?: string | number
  raspolozheniyePolotna?: string | null
  shieldType?: string | null
  grilleLocation?: string | null
}

export function hasInvalidFillingOrientation(state: WicketSharedNavState): boolean {
  return (state.modelId !== '6' || state.fillSide === 0)
    && state.raspolozheniyePolotna !== undefined && !isFillingOrientation(state.raspolozheniyePolotna)
}
