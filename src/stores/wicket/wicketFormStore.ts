import type { FacadeButtTrim, FacadeButtTrimCode, FacadeButtTrimSide } from '../../app/api/wicket.types'
import { appendAdditionalPenSideSummary, type AdditionalPenMode } from '../../components/wicket/additionalPenModes'
import { coverStripError, coverStripSummaryParams, parseCoverStripSelections, type CoverStripDraft } from '../../components/wicket/coverStripState'
import { onWicketConfigurationMutation } from '../../app/api/wicketConfigurationMutation'
import type { ProductRowContext, WicketRootMutationResponse, CoverStripSelection, CoverStripFrameColor } from '../../app/api/wicket.types'
import { isPaintingComplete } from './wicketStepProgress'
import { defineStore, storeToRefs } from 'pinia'
import { ref, computed, onScopeDispose, watch } from 'vue'
import { isParticipantRole, participantRoleLabel } from '../../app/participantRoles'
import { fillingMaterialGroupLabel } from '../../app/fillingMaterialGroups'
import { fillingSideCountLabel, isFillingSideCount, type FillingSideCountSelection } from '../../app/fillingSideCounts'
import { fillingOrientationLabel, isFillingOrientation, type FillingOrientationSelection } from '../../app/fillingOrientations'
import type { CalcBlock } from './types'
import type { PipeProfile, PipeProfileProblem } from '../../app/api/pipeProfiles'
import type { FillingDrawingProfile, FillingDrawingProfileProblem } from '../../app/api/fillingDrawingProfiles'
import type { JumperPlacement, JumperPlacementProblem } from '../../app/api/jumperProperties'
import type {
  WicketAccessoryCompositionResponse,
  WicketAccessoryRole,
  WicketAccessorySelectionPayload,
  OpeningOrientation,
  OpeningOrientationProblem,
} from '../../app/api/wicket.types'
import { useWicketWizardStore } from './wicketWizardStore'
import { applyWicketApiPayloadForModel } from './wicketLoadApiByModel'
import { laterWizardStep, mergeVisitedPages, visitedPagesUpTo } from './wicketStepProgress'
import { onWicketProductRowLockVersionAdvanced } from '../../app/api/wicketProductRowLockVersion'
import { frameSubtypeCapabilities } from '../../components/wicket/frameSubtype'
import { frameSubtypeLabel, isFrameSubtypeCode, type FrameSubtypeSelection } from '../../app/frameSubtypes'
import { grilleSideLabel, type GrilleSideSelection } from '../../app/grilleSides'
import { optionPresenceLabel, presenceFromLockSetId, type OptionPresenceSelection } from '../../app/optionPresence'
import { normalizeSummaryBlocks } from '../../app/summaryCodes'

const RETIRED_STANDALONE_PAGE_IDS = new Set([
  'page_lock_components',
  'page_door_closer',
  'page_bumper',
  'page_skud',
])

const RETIRED_WICKET_PAGES: Record<string, string> = {
  page1: 'page7',
  page6: 'page2',
  page11: 'page12',
  page2_yard_fence_laying: 'page2_yard_fence',
}

/** Поля формы и сводка калитки (отдельно от сессии мастера `wicket-wizard`). */
export const useWicketFormStore = defineStore('wicket-form', () => {
  const data = ref<CalcBlock[]>([])
  // Persisted wire choices and editable drafts are separate: incomplete cards must remain visible to validation.
  const coverStripFrameColor = ref<CoverStripFrameColor | null>(null)
  const coverStrips = ref<CoverStripSelection[]>([])
  const coverStripDrafts = ref<CoverStripDraft[]>([])
  const coverStripDescriptions = ref<string[]>([])
  const fillingNeedsRecalculation = ref(false)
  const fillingFacadeReady = ref<boolean | null>(null)
  const fillingYardReady = ref<boolean | null>(null)
  let fillingDraftGeneration = 0
  function invalidateFillingPreview(side: 'facade' | 'yard'): void {
    if (!['3', '6'].includes(String(useWicketWizardStore().modelId))) return
    fillingDraftGeneration += 1
    if (side === 'facade') fillingFacadeReady.value = false
    fillingYardReady.value = false
  }
  let fillingMetadataVersion = 0
  function markFillingForRecalculation(): void {
    if (!['3', '6'].includes(String(useWicketWizardStore().modelId)) || fillSide.value === 0 || (!idFacade.value && !idYard.value)) return
    invalidateFillingPreview('facade')
    fillingNeedsRecalculation.value = true
  }
  let configurationGeneration = 0
  let coverMetadataVersion = 0
  const coverSnapshot = () => JSON.stringify(coverStripDrafts.value.map(({ unavailable: _unavailable, ...row }) => row))
  function beginCoverStripMutation(context: ProductRowContext): (response: WicketRootMutationResponse | undefined) => boolean {
    const generation = configurationGeneration
    const fillingGeneration = fillingDraftGeneration
    const snapshot = coverSnapshot()
    const wizard = useWicketWizardStore()
    const current = () => generation === configurationGeneration && wizard.orderId === context.orderId
      && wizard.productRowId === context.productRowId && String(wizard.modelId) === String(context.modelId)
    if (!current()) return () => false
    return response => {
      if (!current()) return false
      if (!response) return true
      if (['3', '6'].includes(String(context.modelId)) && response.lockVersion >= fillingMetadataVersion
        && fillingGeneration === fillingDraftGeneration) {
        if (response.fillingNeedsRecalculation !== undefined) fillingNeedsRecalculation.value = response.fillingNeedsRecalculation
        if (typeof response.fillingFacadeReady === 'boolean') fillingFacadeReady.value = response.fillingFacadeReady
        if (typeof response.fillingYardReady === 'boolean') fillingYardReady.value = response.fillingYardReady
        if (response.fenceEdgeFacadeId !== undefined) fenceEdgeFacadeId.value = response.fenceEdgeFacadeId
        if (response.fenceEdgeYardId !== undefined) fenceEdgeYardId.value = response.fenceEdgeYardId
        fillingMetadataVersion = response.lockVersion
      }
      if (response.lockVersion < coverMetadataVersion) return false
      // Missing fields in older responses never erase existing review requirements.
      const pieces = response.coverStrips === undefined ? undefined : parseCoverStripSelections(response.coverStrips)
      if (response.coverStripFrameColor !== undefined) coverStripFrameColor.value = { ...response.coverStripFrameColor }
      if (pieces !== undefined) {
        coverStrips.value = pieces
        if (coverSnapshot() === snapshot) {
          coverStripDrafts.value = pieces.map(row => ({ ...row, parameters: row.parameters.map(p => ({ ...p })) }))
        } else if (response.coverStripFrameColor !== undefined) {
          // Keep newer typed edits, but never let a stale acknowledgement bypass review.
          const token = response.coverStripFrameColor.token
          for (const row of coverStripDrafts.value) {
            if (row.frameColorToken && row.frameColorToken !== token) row.requiresColorConfirmation = true
          }
        }
      }
      coverMetadataVersion = response.lockVersion
      return true
    }
  }
  onScopeDispose(onWicketConfigurationMutation(beginCoverStripMutation))

// Поставщики материала и краски, исполнитель окраски и legacy-сборка
const providesMaterial    = ref<string>('manufacturer')
const providesPaint       = ref<string>('manufacturer')
const providesPrimer = ref<string>('manufacturer')
const doesPaintingFrame  = ref<string>('manufacturer')
const doesAssembly        = ref<string>('manufacturer')
const participantRoleProblems = ref<Record<string, unknown> | null>(null)

// Поля шага "Заполнение"
const fillingSaveBlocked = ref(false)
const fillSide            = ref<FillingSideCountSelection>(1)
watch(fillSide, () => normalizeFillingPaintingPerformer(), { flush: 'sync' })
const materialFacadeGlob = ref<string | null>('siding')
const materialYardGlob   = ref<string | null>(null)
const fillingProfileFacade = ref<FillingDrawingProfile | null>(null)
const fillingProfileFacadeProblem = ref<FillingDrawingProfileProblem | null>(null)
const fillingProfileYard = ref<FillingDrawingProfile | null>(null)
const fillingProfileYardProblem = ref<FillingDrawingProfileProblem | null>(null)

// Поля шага "Столбы / Вариант открытия / Перемычка"
const nalichieStolbovName       = ref<string>('Со столбами')
const hasStolby                  = ref<0 | 1 | null>(null)
  const specialPostsConfiguration = ref(false)
  const specialPostsNote = ref('')
const postsPresenceProblem = ref<JumperPlacementProblem | null>(null)
const jumperPlacement = ref<JumperPlacement | null>(null)
const jumperPlacementProblem = ref<JumperPlacementProblem | null>(null)
const stolbId                    = ref<string | number>('')
const postProfile = ref<PipeProfile | null>(null)
const postProfileProblem = ref<PipeProfileProblem | null>(null)
const jumperProfile = ref<PipeProfile | null>(null)
const jumperProfileProblem = ref<PipeProfileProblem | null>(null)
const stolbName                  = ref<string>('')
const openingOptionName         = ref<string>('')
const openingOptionId           = ref<number | null>(null)
const openingOrientation = ref<OpeningOrientation | null>(null)
const openingOrientationProblem = ref<OpeningOrientationProblem | null>(null)
const openingOptionPathPhoto   = ref<string>('')
const peremichkaPolozheniyeId   = ref<string>('')
const peremichkaPolozheniyeName = ref<string>('')
const assortmentJumperId        = ref<string | number | null>(null)
const peremichkaSortamentName   = ref<string | null>(null)

// Поля шага "Ручка" (дополнительная ручка / скоба)
const isTherePenName   = ref<string>('Не будет')
const isTherePen       = ref<OptionPresenceSelection>(0)
const penProvided        = ref<string>('manufacturer')
const penInstalled       = ref<string>('manufacturer')
const penColor           = ref<string>('')
const penColorId         = ref<number | null>(null)
const additionalPenMaterialItemId = ref<number | null>(null)
const additionalPenStreetMaterialItemId = ref<number | null>(null)
const additionalPenYardMaterialItemId = ref<number | null>(null)
const additionalPenSidesConfigured = ref<number>(0)
const additionalPenStreetMode = ref<AdditionalPenMode | null>(null)
const additionalPenYardMode = ref<AdditionalPenMode | null>(null)
const additionalPenStreetNote = ref('')
const additionalPenYardNote = ref('')
const additionalPenStreetId = ref<number | null>(null)
const additionalPenStreetColorId = ref<number | null>(null)
const additionalPenYardId = ref<number | null>(null)
const additionalPenYardColorId = ref<number | null>(null)
const additionalPenStreetMarking = ref<string>('')
const additionalPenYardMarking = ref<string>('')
const additionalPenStreetColorName = ref<string>('')
const additionalPenYardColorName = ref<string>('')
const additionalPenId     = ref<number | null>(null)
const additionalPenColor  = ref<string>('')
const additionalPenMarking = ref<string>('')

// Поля furniture-разделов (доводчик/отбойник/скуд)
type AddonKey = 'doorCloser' | 'bumper' | 'skud'
interface AddonState { isThere: number; provided: string; installed: string; itemId: number | null; marking: string; itemIds: number[] }
function emptyAddon(): AddonState {
  return { isThere: 0, provided: 'manufacturer', installed: 'manufacturer', itemId: null, marking: '', itemIds: [] }
}
const addons = ref<Record<AddonKey, AddonState>>({ doorCloser: emptyAddon(), bumper: emptyAddon(), skud: emptyAddon() })
interface AccessoryCatalogItem {
  id: number
  name: string
  article: string
  imageUrls: string[]
}
const addonItems = ref<Record<AddonKey, AccessoryCatalogItem[]>>({ doorCloser: [], bumper: [], skud: [] })
const availableSections = ref<string[]>([])
const accessoryCompositionLockVersion = ref<number | null>(null)
const stopRootVersionSync = onWicketProductRowLockVersionAdvanced((advance) => {
  const wizard = useWicketWizardStore()
  const isCurrentContext = wizard.orderId === advance.context.orderId
    && wizard.productRowId === advance.context.productRowId
    && String(wizard.modelId) === advance.context.modelId
  if (
    isCurrentContext
    && accessoryCompositionLockVersion.value === advance.expectedLockVersion
  ) {
    accessoryCompositionLockVersion.value = advance.lockVersion
  }
})
onScopeDispose(stopRootVersionSync)
const accessorySaveGeneration = ref(0)
type AccessorySelections = {
  lockComponents: WicketAccessorySelectionPayload<'lock_component'>[]
  skud: WicketAccessorySelectionPayload<'skud'>[]
  doorClosers: WicketAccessorySelectionPayload<'door_closer'>[]
  bumpers: WicketAccessorySelectionPayload<'bumper'>[]
}
const accessorySelections = ref<AccessorySelections>({ lockComponents: [], skud: [], doorClosers: [], bumpers: [] })

// Поля шага "Тип замка" и ручки в комплекте
const typeLock      = ref<string>('Тип_1')
const lockSetId    = ref<number | null>(null)
const lockPenId    = ref<number | null>(null)
const lockPenMaterialItemId = ref<number | null>(null)
const lockPenColor = ref<string>('')
const lockPenColorId = ref<number | null>(null)
const lockComponentIds = ref<number[]>([])

// Поля шага "Замок"
const isThereLockName = ref<string>('Есть')
const isThereLock     = ref<OptionPresenceSelection>(1)
const providesLock      = ref<string>('manufacturer')
const lockInstaller     = ref<string>('manufacturer')
const lockComponentsProvided = ref<string>('manufacturer')
const lockComponentsInstalled = ref<string>('manufacturer')

// Поля шага "Проем"
const widthProyema      = ref<string>('')
const heightProyema     = ref<string>('')
const clearanceProyema  = ref<string>('')
const openingNote = ref('')
const sostoyaniyeProyema = ref<string>('Готов')

// Поля шага "Расположение полотна"
const raspolozheniyePolotna = ref<FillingOrientationSelection>('vertical')

// Поля шага "Тип щита"
const shieldType       = ref<FrameSubtypeSelection>('noNet')
const doesPaintingFrameCode = computed(() => isParticipantRole(doesPaintingFrame.value) ? doesPaintingFrame.value : null)
const providesPaintCode = computed(() => isParticipantRole(providesPaint.value) ? providesPaint.value : null)
const providesPrimerCode = computed(() => isParticipantRole(providesPrimer.value) ? providesPrimer.value : null)
const paintName = ref('')
const paintSummaryCategoryName = ref('')
const paintId = ref<number | null>(null)
const colorShieldId = paintId
const paintColorId = ref<number | null>(null)
const paintSelectionUnavailable = ref(false)
const savedPaintId = ref<number | null>(null)
const savedPaintColorId = ref<number | null>(null)
const paintSelection = ref<{ isFixedColor: boolean; requiresColorNote: boolean; isPaintAvailable: boolean } | null>(null)
const colorShieldName = ref<string>('')
const colorShieldHex  = ref<string>('')
// null: сохранённый цвет; пустая строка: нейтральный предпросмотр нового выбора.
const colorShieldPreviewHex = ref<string | null>(null)
const colorShieldNote = ref<string>('')
const primerId = ref<number | null>(null)
const primerName = ref<string>('')
const heightTopPart   = ref<string>('0')
const heightLowerPart = ref<string>('0')
const widthSidePart         = ref<string>('0')
const assortmentSideGrilleNetId = ref<string | number | null>(null)
const sideGrilleNetImage = ref<string>('')
const lowerGrilleNetImage = ref<string>('')
const upperGrilleNetImage = ref<string>('')
const assortmentHeightUpperNetId = ref<string | number | null>(null)
const assortmentHeightLowerNetId = ref<string | number | null>(null)
const grilleLocation         = ref<GrilleSideSelection>('hinge')
const netWidthProviderTop  = ref<string>('executor')
const customerNetNote = ref('')
  const customerLockNote = ref('')
  const specialLockConfiguration = ref(false)
  const customerFillingNote = ref('')
  const showCustomerFillingNote = computed(() => providesMaterial.value === 'customer'
    && isFillingSideCount(fillSide.value) && fillSide.value !== 0)
  const customerFillingNoteMissing = computed(() => showCustomerFillingNote.value && !customerFillingNote.value.trim())
  watch(showCustomerFillingNote, visible => {
    if (!visible) customerFillingNote.value = ''
  })
const netWidthProviderLower = ref<string>('executor')
const netWidthProviderSide  = ref<string>('executor')

// Поля шага "Заполнение (фасад)"
const louverMainStripWidth = ref<number | null>(null)
const louverAdditionalStripWidth = ref<number | null>(null)
const louverInstallationStep = ref<number | null>(null)
const louverTopProfileHeight = ref<number | null>(null)
const louverDrawingPreview = ref<{ count: number; bottom: number; top: number; code: string } | null>(null)
const louverLayoutCode = ref<string | null>(null)
const louverLamellaWidth = ref<number | null>(null)
const louverMaterialIsLegacy = ref(false)
const louverBottomGap = ref<number | null>(null)
const louverTopGap = ref<number | null>(null)
const louverLamellaCount = ref<number | null>(null)
const louverHouseOptionCode = ref<string | null>(null)
const idFacade                = ref<string | number>('')
const materialSelectionProblems = ref<Array<{ side: 'facade' | 'yard'; reason: string; message: string }>>([])
const profileTypeFacadeId = ref<number | null>(null)
const typeOfCoatingFacadeId = ref<number | null>(null)
const sidingTypeFacadeId = ref<number | null>(null)
const manufacturerFacadeId    = ref<string | number | null>(null)
const colorFacadeId           = ref<string | number | null>(null)
const materialSupplierFacade = ref<string>('')
const materialFacade          = ref<string>('')
const formFacade              = ref<string>('')
const lamelConcaveSide = ref<'street' | 'yard'>('street')
const lamelConcaveSideSelectable = ref(false)
const lamelWorkingWidthFacade = ref<number | null>(null)
const thicknessFacade         = ref<string>('')
const typeOfCoatingFacade   = ref<string>('')
const colorFacade             = ref<string>('')
const colorFacadeHex          = ref<string>('')
const colorFacadeImage        = ref<string>('')
const coatingFacadeHex        = ref<string>('')
const coatingFacadeImage      = ref<string>('')
const reliefFacadeAlongMode = ref<'stretch' | 'repeat'>('stretch')
const reliefFacadeAcrossMode = ref<'stretch' | 'repeat'>('repeat')
const reliefYardAlongMode = ref<'stretch' | 'repeat'>('stretch')
const reliefYardAcrossMode = ref<'stretch' | 'repeat'>('repeat')
const reliefFacadeImage       = ref<string>('')
const colorFacadeReverseHex   = ref<string>('')
const colorFacadeReverseImage = ref<string>('')
const facadeButtTrimCode = ref<FacadeButtTrimCode | null>(null)
const yardButtTrimCode = ref<FacadeButtTrimCode | null>(null)
const facadeButtTrimSide = ref<FacadeButtTrimSide | null>(null)
const yardButtTrimSide = ref<FacadeButtTrimSide | null>(null)
const facadeButtTrim = ref<FacadeButtTrim | null>(null)
const yardButtTrim = ref<FacadeButtTrim | null>(null)
const layingFacadeCode = ref<'butt' | 'gap' | null>(null)
const layingYardCode = ref<'butt' | 'gap' | null>(null)
const fenceEdgeFacadeId = ref<number | null>(null)
const fenceEdgeYardId = ref<number | null>(null)
const fenceEdgeOptions = ref<import('../../app/api/wicket.types').FenceEdgeOption[]>([])
const yardTrimCode = ref<'none' | 'edge' | null>(null)
const gapYardMm = ref<number | null>(null)
const numberOfSticksYard = ref<number | null>(null)
const gapId                    = ref<number | null>(null)
const gapName                  = ref<number | null>(null)
const numberOfSticks           = ref<number | null>(null)

// Поля шага "Заполнение (двор)"
const idYard                = ref<string | number>('')
const profileTypeYardId = ref<number | null>(null)
const typeOfCoatingYardId = ref<number | null>(null)
const sidingTypeYardId = ref<number | null>(null)
const manufacturerYardId    = ref<string | number | null>(null)
const colorYardId           = ref<string | number | null>(null)
const materialSupplierYard = ref<string>('')
const materialYard          = ref<string>('')
const formYard              = ref<string>('')
const lamelWorkingWidthYard = ref<number | null>(null)
const thicknessYard         = ref<string>('')
const typeOfCoatingYard   = ref<string>('')
const colorYard             = ref<string>('')
const colorYardHex          = ref<string>('')
const colorYardImage        = ref<string>('')
const coatingYardHex        = ref<string>('')
const coatingYardImage      = ref<string>('')
const reliefYardImage       = ref<string>('')

// Цена
const priceRetail  = ref<string | number>('')
const priceDealer  = ref<string | number>('')
const fieldsFilled = ref<number>(0)

  /** Раздел «Заполнение» неполный: сброшен материал или не выбран материал двора при «Две стороны». */
  const isFillSectionIncomplete = computed(() => {
    if (fillSide.value === 0) return false
    const hasFacade = idFacade.value != null && String(idFacade.value).trim() !== ''
    const needYard = fillSide.value === 2
    const hasYard = idYard.value != null && String(idYard.value).trim() !== ''
    return !isFillingSideCount(fillSide.value) || !hasFacade || (needYard && !hasYard)
  })

  function setCodedBlock(blockCode: string, blockName: string, params: Array<{ paramCode: string; name: string; value: string }>): void {
    const block = data.value.find(item => item.blockCode === blockCode)
    if (block) { block.blockName = blockName; block.params = params }
    else data.value.push({ blockCode, blockName, params })
  }

  function updateOrCreateBlock(blockCode: string, params: CalcBlock['params'], blockName: string) {
    data.value = normalizeSummaryBlocks(data.value)
    const block = data.value.find(b => b.blockCode === blockCode)
    if (block) {
      block.blockName = blockName
      block.params = params
    } else {
      data.value.push({ blockCode, blockName, params })
    }
    document.dispatchEvent(new Event('dataUpdated'))
  }

  function buildLockSummaryParams(): CalcBlock['params'] {
    const params: CalcBlock['params'] = [
      { paramCode: 'presence', name: 'Замок есть/нет', value: optionPresenceLabel(isThereLock.value, 'lock') },
    ]
    if (isThereLock.value === 1) {
      params.push({ paramCode: 'lockProvider', name: 'Замок предоставляет', value: specialLockConfiguration.value ? 'Особая конфигурация' : participantRoleLabel('provide', providesLock.value) })
      params.push({ paramCode: 'lockInstaller', name: 'Врезку замка выполняет', value: participantRoleLabel('perform', lockInstaller.value) })
      if (!specialLockConfiguration.value) {
        params.push({ paramCode: 'lockType', name: 'Тип замка', value: providesLock.value === 'customer' ? 'Комплект заказчика' : typeLock.value || '' })
      }
    }
    return params
  }

  function rebuildLockSummaryBlock(): void {
    updateOrCreateBlock('lock', buildLockSummaryParams(), 'Замок')
  }

  function removeAllBlocksExcept(allowedBlockCodes: string[]) {
    data.value = data.value.filter(b => b.blockCode !== undefined && allowedBlockCodes.includes(b.blockCode))
    document.dispatchEvent(new Event('dataUpdated'))
  }

  function resetFacadeFilling(): void {
    fillingProfileFacade.value = null
    fillingProfileFacadeProblem.value = null
    profileTypeFacadeId.value = null
    typeOfCoatingFacadeId.value = null
    sidingTypeFacadeId.value = null
    louverMainStripWidth.value = null
    louverAdditionalStripWidth.value = null
    louverInstallationStep.value = null
    louverTopProfileHeight.value = null
    louverDrawingPreview.value = null
    louverLayoutCode.value = null
    louverLamellaWidth.value = null
    louverMaterialIsLegacy.value = false
    louverBottomGap.value = null
    louverTopGap.value = null
    louverLamellaCount.value = null
    louverHouseOptionCode.value = null
    idFacade.value = ''
    manufacturerFacadeId.value = null
    colorFacadeId.value = null
    materialSupplierFacade.value = ''
    materialFacade.value = ''
    formFacade.value = ''
    thicknessFacade.value = ''
    lamelConcaveSide.value = 'street'
    lamelConcaveSideSelectable.value = false
    lamelWorkingWidthFacade.value = null
    typeOfCoatingFacade.value = ''
    colorFacade.value = ''
    colorFacadeHex.value = ''
    colorFacadeImage.value = ''
    coatingFacadeHex.value = ''
    coatingFacadeImage.value = ''
    reliefFacadeImage.value = ''
    reliefFacadeAlongMode.value = 'stretch'
    reliefFacadeAcrossMode.value = 'repeat'
    colorFacadeReverseHex.value = ''
    colorFacadeReverseImage.value = ''
    fenceEdgeFacadeId.value = null
    facadeButtTrimCode.value = null
    fenceEdgeYardId.value = null
    yardButtTrimCode.value = null
    facadeButtTrimSide.value = null
    yardButtTrimSide.value = null
    facadeButtTrim.value = null
    yardButtTrim.value = null
    layingFacadeCode.value = null
    gapId.value = null
    gapName.value = null
    numberOfSticks.value = null
  }

  function resetYardFilling(): void {
    fenceEdgeYardId.value = null
    yardButtTrimCode.value = null
    yardButtTrimSide.value = null
    yardButtTrim.value = null
    yardTrimCode.value = null
    data.value = data.value.filter(block => block.blockCode !== 'yardFenceTrim')
    layingYardCode.value = null
    gapYardMm.value = null
    numberOfSticksYard.value = null
    fillingProfileYard.value = null
    fillingProfileYardProblem.value = null
    profileTypeYardId.value = null
    typeOfCoatingYardId.value = null
    sidingTypeYardId.value = null
    idYard.value = ''
    manufacturerYardId.value = null
    colorYardId.value = null
    materialSupplierYard.value = ''
    materialYard.value = ''
    formYard.value = ''
    thicknessYard.value = ''
    lamelWorkingWidthYard.value = null
    typeOfCoatingYard.value = ''
    colorYard.value = ''
    colorYardHex.value = ''
    colorYardImage.value = ''
    coatingYardHex.value = ''
    coatingYardImage.value = ''
    reliefYardImage.value = ''
    reliefYardAlongMode.value = 'stretch'
    reliefYardAcrossMode.value = 'repeat'
  }

  function clearFilling(): void {
    resetFacadeFilling()
    resetYardFilling()
    materialFacadeGlob.value = null
    materialYardGlob.value = null
    materialSelectionProblems.value = []
    data.value = data.value.filter(block => !['fillingFacade', 'fillingYard', 'fenceLayingFacade', 'fenceLayingYard'].includes(block.blockCode ?? ''))
  }

  /** Сброс полей формы (сессия заказа/шагов — в `wicket-wizard`). */
  function resetFormFields() {
    configurationGeneration++
    coverMetadataVersion = 0
    materialSelectionProblems.value = []
    fillingSaveBlocked.value = false
    fillingNeedsRecalculation.value = false
    fillingFacadeReady.value = null
    fillingYardReady.value = null
    fillingDraftGeneration += 1
    fillingMetadataVersion = 0
    coverStripFrameColor.value = null
    coverStrips.value = []
    coverStripDrafts.value = []
    coverStripDescriptions.value = []
    data.value = []
    priceRetail.value = ''
    priceDealer.value = ''
    providesMaterial.value = 'manufacturer'
    providesPaint.value = 'manufacturer'
    providesPrimer.value = 'manufacturer'
    doesPaintingFrame.value = 'manufacturer'
    doesAssembly.value = 'manufacturer'
    participantRoleProblems.value = null
    fillSide.value = 1
    materialFacadeGlob.value = 'siding'
    materialYardGlob.value = null
    nalichieStolbovName.value = 'Со столбами'
    hasStolby.value = null
    specialPostsConfiguration.value = false
    specialPostsNote.value = ''
    postsPresenceProblem.value = null
    jumperPlacement.value = null
    jumperPlacementProblem.value = null
    stolbId.value = ''
    postProfile.value = null
    fillingProfileFacade.value = null
    fillingProfileFacadeProblem.value = null
    fillingProfileYard.value = null
    fillingProfileYardProblem.value = null
    postProfileProblem.value = null
    jumperProfile.value = null
    jumperProfileProblem.value = null
    stolbName.value = ''
    openingOptionName.value = ''
    openingOptionId.value = null
    openingOrientation.value = null
    openingOrientationProblem.value = null
    openingOptionPathPhoto.value = ''
    peremichkaPolozheniyeId.value = ''
    peremichkaPolozheniyeName.value = ''
    assortmentJumperId.value = null
    peremichkaSortamentName.value = null
    isTherePenName.value = 'Не будет'
    isTherePen.value = 0
    penProvided.value = 'manufacturer'
    penInstalled.value = 'manufacturer'
    penColor.value = ''
    penColorId.value = null
    additionalPenMaterialItemId.value = null
    additionalPenStreetMaterialItemId.value = null
    additionalPenYardMaterialItemId.value = null
    additionalPenSidesConfigured.value = 0
    additionalPenStreetMode.value = null
    additionalPenYardMode.value = null
    additionalPenStreetNote.value = ''
    additionalPenYardNote.value = ''
    additionalPenStreetId.value = null
    additionalPenStreetColorId.value = null
    additionalPenYardId.value = null
    additionalPenYardColorId.value = null
    additionalPenStreetMarking.value = ''
    additionalPenYardMarking.value = ''
    additionalPenStreetColorName.value = ''
    additionalPenYardColorName.value = ''
    additionalPenId.value = null
    additionalPenColor.value = ''
    additionalPenMarking.value = ''
    addons.value = { doorCloser: emptyAddon(), bumper: emptyAddon(), skud: emptyAddon() }
    addonItems.value = { doorCloser: [], bumper: [], skud: [] }
    availableSections.value = []
    accessoryCompositionLockVersion.value = null
    accessorySaveGeneration.value += 1
    accessorySelections.value = { lockComponents: [], skud: [], doorClosers: [], bumpers: [] }
    typeLock.value = 'Тип_1'
    lockSetId.value = null
    lockPenId.value = null
    lockPenMaterialItemId.value = null
    lockPenColor.value = ''
    lockPenColorId.value = null
    lockComponentIds.value = []
    lockComponentsProvided.value = 'manufacturer'
    lockComponentsInstalled.value = 'manufacturer'
    isThereLockName.value = 'Есть'
    isThereLock.value = 1
    providesLock.value = 'manufacturer'
    lockInstaller.value = 'manufacturer'
    widthProyema.value = ''
    heightProyema.value = ''
    clearanceProyema.value = ''
    openingNote.value = ''
    sostoyaniyeProyema.value = 'Готов'
    raspolozheniyePolotna.value = 'vertical'
    shieldType.value = 'noNet'
    paintName.value = ''
    paintSummaryCategoryName.value = ''
    paintId.value = null
    paintColorId.value = null
    paintSelectionUnavailable.value = false
    savedPaintId.value = null
    savedPaintColorId.value = null
    paintSelection.value = null
    colorShieldName.value = ''
    colorShieldHex.value = ''
    colorShieldPreviewHex.value = null
    colorShieldNote.value = ''
    primerId.value = null
    primerName.value = ''
    heightTopPart.value = '0'
    heightLowerPart.value = '0'
    widthSidePart.value = '0'
    assortmentSideGrilleNetId.value = null
    sideGrilleNetImage.value = ''
    lowerGrilleNetImage.value = ''
    upperGrilleNetImage.value = ''
    assortmentHeightUpperNetId.value = null
    assortmentHeightLowerNetId.value = null
    grilleLocation.value = 'hinge'
    netWidthProviderTop.value = 'executor'
    customerNetNote.value = ''
    customerLockNote.value = ''
    specialLockConfiguration.value = false
    customerFillingNote.value = ''
    netWidthProviderLower.value = 'executor'
    netWidthProviderSide.value = 'executor'
    resetFacadeFilling()
    resetYardFilling()
    document.dispatchEvent(new Event('dataUpdated'))
  }

  function updatePriceBlock(dealer: string | number, retail: string | number) {
    priceDealer.value = dealer
    priceRetail.value = retail
    updateOrCreateBlock('price', [
      { paramCode: 'dealerPrice', name: 'Дилерская цена', value: String(dealer) },
      { paramCode: 'retailPrice', name: 'Рек. розн. цена', value: String(retail) },
    ], 'Цена')
  }

  function selectionsFromRows<Role extends WicketAccessoryRole>(
    rows: WicketAccessoryCompositionResponse[
      Role extends 'lock_component' ? 'lockComponents'
        : Role extends 'skud' ? 'skud'
          : Role extends 'door_closer' ? 'doorClosers'
            : 'bumpers'
    ],
    role: Role,
  ): WicketAccessorySelectionPayload<Role>[] {
    const selections = new Map<number, WicketAccessorySelectionPayload<Role>>()
    for (const row of rows) {
      const materialItemId = Number(row.materialItemId)
      if (!Number.isSafeInteger(materialItemId) || materialItemId <= 0) continue
      const selection = selections.get(materialItemId) ?? {
        role,
        materialItemId,
        providedByManufacturer: false,
        installedByManufacturer: false,
      }
      if (row.relationRole === role) selection.providedByManufacturer = true
      if (row.relationRole === `${role}_installation`) selection.installedByManufacturer = true
      selections.set(materialItemId, selection)
    }
    return [...selections.values()]
  }

  function applyAddonSelections(key: AddonKey, selections: WicketAccessorySelectionPayload[]): void {
    const state = addons.value[key]
    const ids = selections.map(selection => selection.materialItemId)
    const first = selections[0]
    state.isThere = first ? 1 : 0
    state.itemId = first?.materialItemId ?? null
    state.itemIds = ids
    state.provided = !first || first.providedByManufacturer
      ? 'manufacturer'
      : 'customer'
    state.installed = !first || selections.some(selection => selection.installedByManufacturer)
      ? 'manufacturer'
      : 'customer'
  }

  function applyAccessoryComposition(composition: WicketAccessoryCompositionResponse): void {
    accessoryCompositionLockVersion.value = composition.lockVersion
    const lockSelections = selectionsFromRows(composition.lockComponents, 'lock_component')
    const skudSelections = selectionsFromRows(composition.skud, 'skud')
    const doorCloserSelections = selectionsFromRows(composition.doorClosers, 'door_closer')
    const bumperSelections = selectionsFromRows(composition.bumpers, 'bumper')
    accessorySelections.value = {
      lockComponents: lockSelections,
      skud: skudSelections,
      doorClosers: doorCloserSelections,
      bumpers: bumperSelections,
    }
    lockComponentIds.value = lockSelections.map(selection => selection.materialItemId)
    const hasLockComponents = lockSelections.length > 0
    lockComponentsProvided.value = !hasLockComponents || lockSelections.some(selection => selection.providedByManufacturer)
      ? 'manufacturer'
      : 'customer'
    lockComponentsInstalled.value = !hasLockComponents || lockSelections.some(selection => selection.installedByManufacturer)
      ? 'manufacturer'
      : 'customer'
    applyAddonSelections('skud', skudSelections)
    applyAddonSelections('doorCloser', doorCloserSelections)
    applyAddonSelections('bumper', bumperSelections)
  }

  function getAccessorySelections(): {
    lockComponents: WicketAccessorySelectionPayload<'lock_component'>[]
    skud: WicketAccessorySelectionPayload<'skud'>[]
    doorClosers: WicketAccessorySelectionPayload<'door_closer'>[]
    bumpers: WicketAccessorySelectionPayload<'bumper'>[]
  } {
    return {
      lockComponents: accessorySelections.value.lockComponents.map(selection => ({ ...selection })),
      skud: accessorySelections.value.skud.map(selection => ({ ...selection })),
      doorClosers: accessorySelections.value.doorClosers.map(selection => ({ ...selection })),
      bumpers: accessorySelections.value.bumpers.map(selection => ({ ...selection })),
    }
  }

  function selectionBucket(role: WicketAccessoryRole): WicketAccessorySelectionPayload[] {
    if (role === 'lock_component') return accessorySelections.value.lockComponents
    if (role === 'skud') return accessorySelections.value.skud
    if (role === 'door_closer') return accessorySelections.value.doorClosers
    return accessorySelections.value.bumpers
  }

  function setAccessorySelections(
    role: WicketAccessoryRole,
    selections: WicketAccessorySelectionPayload[],
  ): void {
    const exact = selections
      .filter(selection => selection.role === role)
      .map(selection => ({ ...selection }))
    if (role === 'lock_component') accessorySelections.value.lockComponents = exact as WicketAccessorySelectionPayload<'lock_component'>[]
    else if (role === 'skud') accessorySelections.value.skud = exact as WicketAccessorySelectionPayload<'skud'>[]
    else if (role === 'door_closer') accessorySelections.value.doorClosers = exact as WicketAccessorySelectionPayload<'door_closer'>[]
    else accessorySelections.value.bumpers = exact as WicketAccessorySelectionPayload<'bumper'>[]
  }

  function replaceAccessorySelectionIds(
    role: WicketAccessoryRole,
    ids: number[],
    defaults: { providedByManufacturer: boolean; installedByManufacturer: boolean } = {
      providedByManufacturer: true,
      installedByManufacturer: false,
    },
  ): void {
    const uniqueIds = [...new Set(ids.filter(id => Number.isSafeInteger(id) && id > 0))]
    const existing = new Map(selectionBucket(role).map(selection => [selection.materialItemId, selection]))
    const next = uniqueIds.map((materialItemId, index): WicketAccessorySelectionPayload => ({
      role,
      materialItemId,
      providedByManufacturer: existing.get(materialItemId)?.providedByManufacturer ?? defaults.providedByManufacturer,
      installedByManufacturer: existing.get(materialItemId)?.installedByManufacturer
        ?? (defaults.installedByManufacturer && index === 0),
    }))
    if (role === 'lock_component') accessorySelections.value.lockComponents = next as WicketAccessorySelectionPayload<'lock_component'>[]
    else if (role === 'skud') accessorySelections.value.skud = next as WicketAccessorySelectionPayload<'skud'>[]
    else if (role === 'door_closer') accessorySelections.value.doorClosers = next as WicketAccessorySelectionPayload<'door_closer'>[]
    else accessorySelections.value.bumpers = next as WicketAccessorySelectionPayload<'bumper'>[]
  }

  function setAccessoryGroupProvided(role: WicketAccessoryRole, providedByManufacturer: boolean): void {
    selectionBucket(role).forEach(selection => { selection.providedByManufacturer = providedByManufacturer })
  }

  function setAccessoryGroupInstalled(role: WicketAccessoryRole, installedByManufacturer: boolean): void {
    selectionBucket(role).forEach((selection, index) => {
      selection.installedByManufacturer = installedByManufacturer && index === 0
    })
  }

  function clearAccessorySelections(role: WicketAccessoryRole): void {
    replaceAccessorySelectionIds(role, [])
  }

  function beginAccessorySave(): number {
    accessorySaveGeneration.value += 1
    return accessorySaveGeneration.value
  }

  function isCurrentAccessorySave(generation: number): boolean {
    return accessorySaveGeneration.value === generation
  }

  /**
   * Вычисляет visitedPages и activePage по текущему состоянию ref'ов.
   * Используется при пустом visitedPages из API (старые заказы).
   * Логика повторяет BaseModel::isStepCompleted / getReachedStepProgress.
   */
  function computeProgressFromState(apiData?: Record<string, unknown>): { visitedPages: string[]; activePage: string } {
    const modelId = String(apiData?.modelId ?? useWicketWizardStore().modelId ?? '')
    const stepOrder = modelId === '2'
      ? [
          'page7',
          'page5',
          'page3',
          'page2',
          'page2_facade_profnastil',
          'page_painting',
          'page_priming',
          'page9',
          'page_lock_type',
          'page10',
          'page_cover_strip',
          'page_additional_materials',
          'page12',
        ]
      : ['page7', 'page5', 'page3', 'page2', 'page_painting', 'page_priming', 'page9', 'page10', 'page_cover_strip', 'page_additional_materials', 'page12']
    const visited: string[] = []
    let active = 'page7'

    function notEmpty(v: unknown): boolean {
      return v != null && String(v).trim() !== ''
    }
    function numGt(key: string | number, n: number): boolean {
      const v = typeof key === 'number' ? key : Number(key)
      return !isNaN(v) && v > n
    }

    for (const pageId of stepOrder) {
      if (fillSide.value === 0 && pageId.startsWith('page2_')) continue
      if (providesMaterial.value === 'customer' && pageId.startsWith('page2_')) continue
      let completed = false
      switch (pageId) {
        case 'page2':
          completed = isFillingSideCount(fillSide.value) && ((modelId === '6' && fillSide.value !== 0) || isFillingOrientation(raspolozheniyePolotna.value))
          break
        case 'page2_facade_profnastil':
          completed = !!(idFacade.value && String(idFacade.value))
          break
        case 'page3':
          completed = isFrameSubtypeCode(shieldType.value)
            && [
              [netWidthProviderTop.value, heightTopPart.value],
              [netWidthProviderLower.value, heightLowerPart.value],
              [netWidthProviderSide.value, widthSidePart.value],
            ].every(([provider, size]) => provider !== 'customExecutor' || (Number(size) > 0 && !!customerNetNote.value.trim()))
          break
        case 'page_painting':
          completed = isPaintingComplete({ providerCode: providesPaintCode.value, performerCode: doesPaintingFrameCode.value, paintId: paintId.value, paintColorId: paintColorId.value, selection: paintSelection.value, note: colorShieldNote.value, unavailable: paintSelectionUnavailable.value, savedPaintId: savedPaintId.value, savedPaintColorId: savedPaintColorId.value })
          break
        case 'page5':
          completed = openingOptionId.value != null && (Number(openingOptionId.value) || 0) > 0
          break
        case 'page7':
          completed = numGt(widthProyema.value as string | number, 0) && numGt(heightProyema.value as string | number, 0)
          break
        case 'page_priming':
          // Primer is optional; it must not block restoring a completed order.
          completed = true
          break
        case 'page9':
          completed = isThereLock.value !== null
          break
        case 'page_lock_type':
          completed = isThereLock.value !== 1 || providesLock.value === 'customer' || lockSetId.value != null
          break
        case 'page10':
          completed = isTherePen.value !== null
          break
        case 'page_cover_strip':
          completed = !coverStripError(coverStripDrafts.value)
          break
        case 'page_additional_materials':
          completed = true
          break
        case 'page12':
          completed = notEmpty(priceRetail.value)
          break
        default:
          break
      }
      if (completed) {
        visited.push(pageId)
        active = pageId
      } else {
        active = pageId
        break
      }
    }
    return { visitedPages: visited, activePage: active }
  }

  function normalizeFillingPaintingPerformer(): void {
    if ((fillSide.value !== 1 && fillSide.value !== 2) || doesPaintingFrame.value !== 'customer') return
    doesPaintingFrame.value = 'manufacturer'
    data.value = data.value.map(block => block.blockCode !== 'painting' ? block : {
      ...block, params: block.params.map(param => param.paramCode !== 'paintingPerformer' ? param : {
        ...param, value: participantRoleLabel('perform', 'manufacturer'),
      }),
    })
  }

  /** Заполняет состояние из ответа API get-data (редактирование расчёта). */
  function loadFromApi(apiData: Record<string, unknown>) {
    colorShieldPreviewHex.value = null
    louverDrawingPreview.value = null
    configurationGeneration++
    coverMetadataVersion = typeof apiData.lockVersion === 'number' ? apiData.lockVersion : 0
    fillingNeedsRecalculation.value = ['3', '6'].includes(String(apiData.modelId ?? useWicketWizardStore().modelId)) && apiData.fillingNeedsRecalculation === true
    fillingFacadeReady.value = typeof apiData.fillingFacadeReady === 'boolean' ? apiData.fillingFacadeReady : null
    fillingYardReady.value = typeof apiData.fillingYardReady === 'boolean' ? apiData.fillingYardReady : null
    fillingMetadataVersion = Number(apiData.lockVersion ?? 0)
    coverStripFrameColor.value = (apiData.coverStripFrameColor as CoverStripFrameColor | undefined) ?? null
    coverStrips.value = parseCoverStripSelections(apiData.coverStrips ?? [])
    coverStripDrafts.value = coverStrips.value.map(row => ({ ...row, parameters: row.parameters.map(p => ({ ...p })) }))
    const summary = normalizeSummaryBlocks(apiData.coverStripSummary && typeof apiData.coverStripSummary === 'object' ? [apiData.coverStripSummary as CalcBlock] : Array.isArray(apiData.orders) ? apiData.orders : Array.isArray(apiData.data) ? apiData.data : [])
    const coverStripParams = summary.find(block => block.blockCode === 'coverStrips')?.params ?? []
    coverStripDescriptions.value = coverStrips.value.map((row, index) =>
      String(coverStripParams.find(param => param.paramCode === `coverStrip${index + 1}`)?.value ?? `Нащельник #${row.materialItemId}`),
    )
    materialSelectionProblems.value = []
    const wizard = useWicketWizardStore()
    const w = storeToRefs(wizard)
    const refMap: Record<string, { value: unknown }> = {
      orderId: w.orderId,
      productRowId: w.productRowId,
      modelId: w.modelId,
      productType: w.productType,
      model: w.model,
      providesMaterial,
      providesPaint,
      providesPrimer,
      participantRoleProblems,
      doesPaintingFrame,
      doesAssembly,
      fillSide,
      materialFacadeGlob,
      materialYardGlob,
      fillingProfileFacade,
      fillingProfileFacadeProblem,
      fillingProfileYard,
      fillingProfileYardProblem,
      nalichieStolbovName,
      hasStolby,
      postsPresenceProblem,
      jumperPlacement,
      jumperPlacementProblem,
      stolbId,
      postProfile,
      postProfileProblem,
      jumperProfile,
      jumperProfileProblem,
      stolbName,
      openingOptionName,
      openingOptionId,
      openingOrientation,
      openingOrientationProblem,
      openingOptionPathPhoto,
      peremichkaPolozheniyeId,
      peremichkaPolozheniyeName,
      assortmentJumperId,
      peremichkaSortamentName,
      isTherePenName,
      isTherePen,
      penProvided,
      penInstalled,
      penColor,
      penColorId,
      additionalPenMaterialItemId,
      additionalPenStreetMaterialItemId,
      additionalPenYardMaterialItemId,
      additionalPenSidesConfigured,
      additionalPenStreetMode,
      additionalPenYardMode,
      additionalPenStreetNote,
      additionalPenYardNote,
      additionalPenStreetId,
      additionalPenStreetColorId,
      additionalPenYardId,
      additionalPenYardColorId,
      additionalPenStreetMarking,
      additionalPenYardMarking,
      additionalPenStreetColorName,
      additionalPenYardColorName,
      additionalPenId,
      additionalPenColor,
      additionalPenMarking,
      typeLock,
      lockSetId,
      lockPenId,
      lockPenMaterialItemId,
      lockPenColor,
      lockPenColorId,
    lockComponentIds,
    lockComponentsProvided,
    lockComponentsInstalled,
      isThereLockName,
      isThereLock,
      providesLock,
      lockInstaller,
      widthProyema,
      heightProyema,
      clearanceProyema,
      sostoyaniyeProyema,
      raspolozheniyePolotna,
      shieldType,
      paintName, paintSummaryCategoryName, paintId, paintColorId, paintSelectionUnavailable, paintSelection,
      colorShieldId,
      colorShieldName,
      colorShieldHex,
      colorShieldNote,
      primerId,
      primerName,
      heightTopPart,
      heightLowerPart,
      widthSidePart,
      assortmentSideGrilleNetId,
      sideGrilleNetImage,
      lowerGrilleNetImage,
      upperGrilleNetImage,
      assortmentHeightUpperNetId,
      assortmentHeightLowerNetId,
      grilleLocation,
      netWidthProviderTop,
      customerNetNote,
      netWidthProviderLower,
      netWidthProviderSide,
      louverMainStripWidth, louverAdditionalStripWidth, louverInstallationStep, louverTopProfileHeight, louverDrawingPreview, louverLayoutCode, louverLamellaWidth, louverMaterialIsLegacy, louverBottomGap, louverTopGap, louverLamellaCount, louverHouseOptionCode,
      idFacade,
      materialSelectionProblems,
      profileTypeFacadeId,
      typeOfCoatingFacadeId,
      sidingTypeFacadeId,
      manufacturerFacadeId,
      colorFacadeId,
      materialSupplierFacade,
      materialFacade,
      formFacade,
      thicknessFacade,
      lamelConcaveSide,
      lamelConcaveSideSelectable,
      lamelWorkingWidthFacade,
      typeOfCoatingFacade,
      colorFacade,
      colorFacadeHex,
      colorFacadeImage,
      coatingFacadeHex,
      coatingFacadeImage,
      reliefFacadeImage,
      reliefFacadeAlongMode,
      reliefFacadeAcrossMode,
      colorFacadeReverseHex,
      colorFacadeReverseImage,
      fenceEdgeFacadeId, fenceEdgeYardId, fenceEdgeOptions,
      facadeButtTrimCode, facadeButtTrimSide, facadeButtTrim, layingFacadeCode, layingYardCode, yardTrimCode, gapYardMm, numberOfSticksYard,
      yardButtTrimCode, yardButtTrimSide, yardButtTrim,
      gapId,
      gapName,
      numberOfSticks,
      idYard,
      profileTypeYardId,
      typeOfCoatingYardId,
      sidingTypeYardId,
      manufacturerYardId,
      colorYardId,
      materialSupplierYard,
      materialYard,
      formYard,
      thicknessYard,
      lamelWorkingWidthYard,
      typeOfCoatingYard,
      colorYard,
      colorYardHex,
      colorYardImage,
      coatingYardHex,
      coatingYardImage,
      reliefYardImage,
      reliefYardAlongMode,
      reliefYardAcrossMode,
      priceRetail,
      priceDealer,
    }

    const modelIdForLoad = String(
      apiData.modelId != null && apiData.modelId !== ''
        ? apiData.modelId
        : (w.modelId.value ?? ''),
    )
    if (import.meta.env.DEV && modelIdForLoad === '2') {
      console.info('[type2-drawing] API get-data', {
        idFacade: apiData.idFacade,
        colorFacade: apiData.colorFacade,
        colorFacadeHex: apiData.colorFacadeHex,
        colorFacadeImage: apiData.colorFacadeImage,
      })
    }
    fillingSaveBlocked.value = false
    customerLockNote.value = typeof apiData.customerLockNote === 'string' ? apiData.customerLockNote : ''
    // The existing API field also stores notes for other customer filling materials.
    customerFillingNote.value = typeof apiData.customerSidingNote === 'string' ? apiData.customerSidingNote : ''
    applyWicketApiPayloadForModel(modelIdForLoad, apiData, refMap)
    providesPrimer.value = 'manufacturer'
    specialPostsConfiguration.value = hasStolby.value === 0 && (apiData.specialPostsConfiguration === 1 || apiData.specialPostsConfiguration === '1' || apiData.specialPostsConfiguration === true)
    openingNote.value = typeof apiData.openingNote === 'string' ? apiData.openingNote : ''
    specialPostsNote.value = hasStolby.value === 0 && typeof apiData.specialPostsNote === 'string' ? apiData.specialPostsNote : ''
    if (specialPostsConfiguration.value) nalichieStolbovName.value = 'Особая конфигурация'
    normalizeFillingPaintingPerformer()
    if (fillSide.value === 0) clearFilling()
    savedPaintId.value = paintId.value
    savedPaintColorId.value = paintColorId.value
    for (const key of [
      'manufacturerFacadeId',
      'colorFacadeId',
      'manufacturerYardId',
      'colorYardId',
    ] as const) {
      if (apiData[key] === null || apiData[key] === '') {
        refMap[key].value = null
      }
    }
    isThereLock.value = providesLock.value === 'customer' ? 1 : presenceFromLockSetId(lockSetId.value)
    specialLockConfiguration.value = providesLock.value === 'customer'
      && (apiData.specialLockConfiguration === 1 || apiData.specialLockConfiguration === '1' || apiData.specialLockConfiguration === true)
    isThereLockName.value = optionPresenceLabel(isThereLock.value, 'lock')
    if (import.meta.env.DEV && modelIdForLoad === '2') {
      console.info('[type2-drawing] Pinia after loadFromApi', {
        idFacade: idFacade.value,
        colorFacade: colorFacade.value,
        colorFacadeHex: colorFacadeHex.value,
        colorFacadeImage: colorFacadeImage.value,
      })
    }

    // Когда additionalPenId задан, цвет хранится в penColor — синхронизируем additionalPenColor
    if (additionalPenId.value != null && penColor.value && !additionalPenColor.value) {
      additionalPenColor.value = penColor.value
    }

    // Прогресс мастера: reachedStep из API; при уже рассчитанной цене — последний шаг page12.
    const apiVisited = Array.isArray(apiData.visitedPages)
      ? (apiData.visitedPages as string[])
          .map(page => RETIRED_WICKET_PAGES[page] ?? page)
          .filter(page => !RETIRED_STANDALONE_PAGE_IDS.has(page))
      : []
    const savedActive =
      typeof apiData.activePage === 'string' && apiData.activePage
        ? apiData.activePage
        : typeof apiData.reachedStep === 'string' && apiData.reachedStep
          ? apiData.reachedStep
          : 'page7'
    const replacementPage = RETIRED_WICKET_PAGES[savedActive]
    const apiActive = replacementPage ?? savedActive
    const hasPrice =
      (priceRetail.value !== null && priceRetail.value !== '' && String(priceRetail.value).trim() !== '')
      || (apiData.priceRetail !== null && apiData.priceRetail !== undefined && String(apiData.priceRetail).trim() !== '')

    const computedProgress = computeProgressFromState(apiData)
    let active = RETIRED_STANDALONE_PAGE_IDS.has(apiActive)
      ? computedProgress.activePage
      : apiActive
    if (hasPrice) {
      active = laterWizardStep(active, 'page12')
    } else if (apiVisited.length === 0 && !replacementPage) {
      active = computedProgress.activePage
    }

    if (fillSide.value === 0 && active.startsWith('page2_')) active = 'page_painting'
    if (providesMaterial.value === 'customer' && active.startsWith('page2_')) active = 'page2'
    if (active === 'page2_lamel_concave_side' && !lamelConcaveSideSelectable.value) active = 'page2_facade_lamel'
    const shouldStartFromFirstPage = modelIdForLoad === '2' && !replacementPage
    w.activePage.value = shouldStartFromFirstPage ? 'page7' : active
    w.visitedPages.value =
      apiVisited.length > 0 || replacementPage
        ? mergeVisitedPages(visitedPagesUpTo(active, apiVisited), computedProgress.visitedPages)
        : computedProgress.visitedPages

    if (fillSide.value === 0) w.visitedPages.value = w.visitedPages.value.filter(page => !page.startsWith('page2_'))
    else if (providesMaterial.value === 'customer') w.visitedPages.value = w.visitedPages.value.filter(page => !page.startsWith('page2_'))

    // Восстанавливаем блоки сводки из загруженных данных
    rebuildSummaryBlocks()
  }

  /** Собирает блоки сводки из текущего состояния (для редактирования и синхронизации). */
  function rebuildSummaryBlocks() {
    const blocks: CalcBlock[] = []

    // Заполнение
    const fillParams: CalcBlock['params'] = [
      { paramCode: 'fillingProvider', name: 'Материал заполнения', value: participantRoleLabel('provide', providesMaterial.value) },
      { paramCode: 'sideCount', name: 'Сторона заполнения', value: fillingSideCountLabel(fillSide.value) },
      { paramCode: 'facadeGroup', name: 'Материал заполнения (фасад)', value: fillingMaterialGroupLabel(materialFacadeGlob.value) },
    ]
    if (fillSide.value === 2) {
      fillParams.push({ paramCode: 'yardGroup', name: 'Материал заполнения (двор)', value: fillingMaterialGroupLabel(materialYardGlob.value) })
    }
    if (fillSide.value === 0) fillParams.splice(0, fillParams.length, { paramCode: 'sideCount', name: 'Сторона заполнения', value: fillingSideCountLabel(0) })
    blocks.push({ blockCode: 'filling', blockName: 'Заполнение', params: fillParams })

    // Заполнение (фасад) — сайдинг или профлист
    if (fillSide.value !== 0 && (idFacade.value || materialFacade.value)) {
      const isProfnastil = materialFacadeGlob.value === 'profnastil'
      blocks.push({
        blockCode: 'fillingFacade', blockName: 'Заполнение (фасад)',
        params: isProfnastil
          ? [
              { paramCode: 'materialManufacturer', name: 'Производитель материала', value: materialSupplierFacade.value },
              { paramCode: 'material', name: 'Материал', value: materialFacade.value },
              { paramCode: 'sheetThickness', name: 'Толщина листа', value: thicknessFacade.value },
              { paramCode: 'coating', name: 'Тип покрытия', value: typeOfCoatingFacade.value },
              { paramCode: 'color', name: 'Цвет', value: colorFacade.value },
            ]
          : [
              { paramCode: 'materialManufacturer', name: 'Производитель материала', value: materialSupplierFacade.value },
              { paramCode: 'material', name: 'Материал', value: materialFacade.value },
              { paramCode: 'form', name: 'Форма', value: formFacade.value },
              { paramCode: 'coating', name: 'Тип покрытия', value: typeOfCoatingFacade.value },
              { paramCode: 'color', name: 'Цвет', value: colorFacade.value },
            ],
      })
    }

    // Заполнение (двор) — только при "Две стороны"
    if (fillSide.value === 2 && (idYard.value || materialYard.value)) {
      const isProfnastil = materialYardGlob.value === 'profnastil'
      blocks.push({
        blockCode: 'fillingYard', blockName: 'Заполнение (двор)',
        params: isProfnastil
          ? [
              { paramCode: 'materialManufacturer', name: 'Производитель материала', value: materialSupplierYard.value },
              { paramCode: 'material', name: 'Материал', value: materialYard.value },
              { paramCode: 'sheetThickness', name: 'Толщина листа', value: thicknessYard.value },
              { paramCode: 'coating', name: 'Тип покрытия', value: typeOfCoatingYard.value },
              { paramCode: 'color', name: 'Цвет', value: colorYard.value },
            ]
          : [
              { paramCode: 'materialManufacturer', name: 'Производитель материала', value: materialSupplierYard.value },
              { paramCode: 'material', name: 'Материал', value: materialYard.value },
              { paramCode: 'form', name: 'Форма', value: formYard.value },
              { paramCode: 'coating', name: 'Тип покрытия', value: typeOfCoatingYard.value },
              { paramCode: 'color', name: 'Цвет', value: colorYard.value },
            ],
      })
    }

    if (String(useWicketWizardStore().modelId) === '3' && fillSide.value === 2 && Number(gapName.value) > 0 && yardTrimCode.value !== null) {
      blocks.push({ blockCode: 'yardFenceTrim', blockName: 'Подрезка планок (двор)', params: [{ paramCode: 'yardTrimCode', name: 'Подрезка планок', value: yardTrimCode.value === 'edge' ? 'С подрезкой' : 'Без подрезки' }] })
    }

    // Столбы / вариант открытия / перемычка
    const stolbParams: CalcBlock['params'] = [
      { paramCode: 'postsPresence', name: 'Наличие столбов', value: nalichieStolbovName.value },
    ]
    if (hasStolby.value === 1 && stolbName.value) {
      stolbParams.push({ paramCode: 'postProfile', name: 'Профиль столбов', value: stolbName.value })
    }
    if (openingOptionName.value) {
      stolbParams.push({ paramCode: 'openingOption', name: 'Вариант открытия', value: openingOptionName.value })
    }
    if (peremichkaPolozheniyeName.value) {
      stolbParams.push({ paramCode: 'jumperPlacement', name: 'Положение перемычки', value: peremichkaPolozheniyeName.value })
    }
    if (peremichkaSortamentName.value) {
      stolbParams.push({ paramCode: 'jumperProfile', name: 'Профиль перемычки', value: peremichkaSortamentName.value })
    }
    blocks.push({ blockCode: 'postsOpeningJumper', blockName: 'Столбы / вариант открытия / перемычка', params: stolbParams })

    // Расположение полотна
    if (fillSide.value !== 0) blocks.push({
      blockCode: 'fillingOrientation', blockName: 'Расположение полотна',
      params: [{ paramCode: 'fillingOrientation', name: 'Расположение полотна', value: fillingOrientationLabel(raspolozheniyePolotna.value) }],
    })

    // Тип щита
    const shieldParams: CalcBlock['params'] = [
      { paramCode: 'frameSubtype', name: 'Тип щита', value: frameSubtypeLabel(shieldType.value) },
    ]
    const shieldCapabilities = frameSubtypeCapabilities(shieldType.value)
    if (shieldCapabilities.top && heightTopPart.value && heightTopPart.value !== '0') {
      shieldParams.push({ paramCode: 'upperHeight', name: 'Высота верхней части', value: heightTopPart.value })
    }
    if (shieldCapabilities.lower && heightLowerPart.value && heightLowerPart.value !== '0') {
      shieldParams.push({ paramCode: 'lowerHeight', name: 'Высота нижней части', value: heightLowerPart.value })
    }
    if (shieldCapabilities.side) {
      if (widthSidePart.value && widthSidePart.value !== '0') {
        shieldParams.push({ paramCode: 'sideWidth', name: 'Ширина боковой части', value: widthSidePart.value })
      }
      if (grilleLocation.value) {
        shieldParams.push({ paramCode: 'grilleSide', name: 'Расположение решётки', value: grilleSideLabel(grilleLocation.value) })
      }
    }
    blocks.push({ blockCode: 'frameSubtype', blockName: 'Тип щита', params: shieldParams })

    const paintingParams: CalcBlock['params'] = [
      { paramCode: 'paintProvider', name: 'Поставщик краски', value: participantRoleLabel('provide', providesPaint.value) },
      { paramCode: 'paintingPerformer', name: 'Окраска каркаса', value: participantRoleLabel('perform', doesPaintingFrame.value) },
    ]
    if (paintSummaryCategoryName.value) paintingParams.push({ paramCode: 'paintCategory', name: 'Категория краски', value: paintSummaryCategoryName.value })
    if (paintName.value) paintingParams.push({ paramCode: 'paintProduct', name: 'Краска', value: paintName.value })
    if (colorShieldName.value) paintingParams.push({ paramCode: 'color', name: 'Цвет рамы', value: colorShieldName.value })
    if (colorShieldNote.value) paintingParams.push({ paramCode: 'paintNote', name: 'Примечание к цвету краски', value: colorShieldNote.value })
    if (primerName.value) paintingParams.push(
      { paramCode: 'primer', name: 'Грунтовка', value: primerName.value },
    )
    blocks.push({ blockCode: 'painting', blockName: 'Окраска', params: paintingParams })

    // Проем
    if (widthProyema.value || heightProyema.value || clearanceProyema.value || openingNote.value) {
      blocks.push({
        blockCode: 'opening', blockName: 'Проем',
        params: [
          { paramCode: 'width', name: 'Ширина', value: widthProyema.value },
          { paramCode: 'height', name: 'Высота', value: heightProyema.value },
          { paramCode: 'clearance', name: 'Просвет', value: clearanceProyema.value },
          { paramCode: 'openingCondition', name: 'Состояние проема', value: sostoyaniyeProyema.value },
          ...(openingNote.value ? [{ paramCode: 'openingNote', name: 'Примечание', value: openingNote.value }] : []),
        ],
      })
    }

    // Замок
    blocks.push({ blockCode: 'lock', blockName: 'Замок', params: buildLockSummaryParams() })

    // Дополнительная ручка
    const penParams: CalcBlock['params'] = [
      { paramCode: 'presence', name: 'Дополнительная ручка', value: optionPresenceLabel(isTherePen.value, 'optional') },
    ]
    const explicitPenModes = additionalPenStreetMode.value !== null || additionalPenYardMode.value !== null
    if (isTherePen.value === 1 && !explicitPenModes) {
      penParams.push({ paramCode: 'penProvider', name: 'Ручку предоставляет', value: participantRoleLabel('provide', penProvided.value) })
      penParams.push({ paramCode: 'penInstaller', name: 'Ручку устанавливает', value: participantRoleLabel('install', penInstalled.value) })
      if (additionalPenSidesConfigured.value !== 1 && penProvided.value === 'manufacturer') {
        if ((additionalPenMaterialItemId.value ?? additionalPenId.value) != null && additionalPenMarking.value) {
          penParams.push({ paramCode: 'penModel', name: 'Модель ручки', value: additionalPenMarking.value })
        }
        penParams.push({ paramCode: 'penColor', name: 'Цвет ручки', value: additionalPenColor.value || penColor.value })
      }
    }
    if (additionalPenSidesConfigured.value === 1) {
      appendAdditionalPenSideSummary(penParams, {
        side: 'street', mode: additionalPenStreetMode.value, id: additionalPenStreetMaterialItemId.value ?? additionalPenStreetId.value,
        marking: additionalPenStreetMarking.value, color: additionalPenStreetColorName.value, note: additionalPenStreetNote.value,
      })
      appendAdditionalPenSideSummary(penParams, {
        side: 'yard', mode: additionalPenYardMode.value, id: additionalPenYardMaterialItemId.value ?? additionalPenYardId.value,
        marking: additionalPenYardMarking.value, color: additionalPenYardColorName.value, note: additionalPenYardNote.value,
      })
    }
    blocks.push({ blockCode: 'additionalPen', blockName: 'Дополнительная ручка', params: penParams })

    // Цена
    if (priceDealer.value || priceRetail.value) {
      blocks.push({
        blockCode: 'price', blockName: 'Цена',
        params: [
          { paramCode: 'dealerPrice', name: 'Дилерская цена', value: String(priceDealer.value) },
          { paramCode: 'retailPrice', name: 'Рек. розн. цена', value: String(priceRetail.value) },
        ],
      })
    }

    if (coverStrips.value.length) blocks.push({ blockCode: 'coverStrips', blockName: 'Нащельники', params: coverStripSummaryParams(coverStrips.value, coverStripDescriptions.value) })
    data.value = blocks
    document.dispatchEvent(new Event('dataUpdated'))
  }

  return {
    fillingNeedsRecalculation, fillingFacadeReady, fillingYardReady, markFillingForRecalculation, invalidateFillingPreview,
    beginCoverStripMutation, coverStripFrameColor, coverStrips, coverStripDrafts, coverStripDescriptions,
    data,
    providesMaterial,
    providesPaint,
    providesPrimer,
    participantRoleProblems,
    doesPaintingFrame,
    doesAssembly,
    fillSide,
    materialFacadeGlob,
    materialYardGlob,
    nalichieStolbovName,
    hasStolby,
    specialPostsConfiguration,
    specialPostsNote,
    postsPresenceProblem,
    jumperPlacement,
    jumperPlacementProblem,
    stolbId,
    postProfile,
    fillingProfileFacade,
    fillingProfileFacadeProblem,
    fillingProfileYard,
    fillingProfileYardProblem,
    postProfileProblem,
    jumperProfile,
    jumperProfileProblem,
    stolbName,
    openingOptionName,
    openingOptionId,
    openingOrientation,
    openingOrientationProblem,
    openingOptionPathPhoto,
    peremichkaPolozheniyeId,
    peremichkaPolozheniyeName,
    assortmentJumperId,
    peremichkaSortamentName,
    isTherePenName,
    isTherePen,
    penProvided,
    penInstalled,
    penColor,
    penColorId,
    additionalPenMarking,
    additionalPenMaterialItemId,
    additionalPenStreetMaterialItemId,
    additionalPenYardMaterialItemId,
    additionalPenSidesConfigured,
    additionalPenStreetMode,
    additionalPenYardMode,
    additionalPenStreetNote,
    additionalPenYardNote,
    additionalPenStreetId,
    additionalPenStreetColorId,
    additionalPenYardId,
    additionalPenYardColorId,
    additionalPenStreetMarking,
    additionalPenYardMarking,
    additionalPenStreetColorName,
    additionalPenYardColorName,
    additionalPenId,
    additionalPenColor,
    typeLock,
    lockSetId,
    lockPenId,
    lockPenMaterialItemId,
    lockPenColor,
    lockPenColorId,
    lockComponentIds,
    lockComponentsProvided,
    lockComponentsInstalled,
    isThereLockName,
    isThereLock,
    providesLock,
    lockInstaller,
    widthProyema,
    heightProyema,
    clearanceProyema,
    openingNote,
    sostoyaniyeProyema,
    raspolozheniyePolotna,
    shieldType,
    doesPaintingFrameCode, providesPaintCode, providesPrimerCode,
    paintName, paintSummaryCategoryName, paintId, paintColorId, paintSelectionUnavailable, paintSelection,
    colorShieldId,
    colorShieldName,
    colorShieldHex,
    colorShieldPreviewHex,
    colorShieldNote,
    primerId,
    primerName,
    heightTopPart,
    heightLowerPart,
    widthSidePart,
    assortmentSideGrilleNetId,
    sideGrilleNetImage,
    lowerGrilleNetImage,
    upperGrilleNetImage,
    assortmentHeightUpperNetId,
    assortmentHeightLowerNetId,
    grilleLocation,
    netWidthProviderTop,
    customerNetNote,
    customerLockNote,
    specialLockConfiguration,
    customerFillingNote,
    showCustomerFillingNote,
    customerFillingNoteMissing,
    netWidthProviderLower,
    netWidthProviderSide,
    louverMainStripWidth, louverAdditionalStripWidth, louverInstallationStep, louverTopProfileHeight, louverDrawingPreview, louverLayoutCode, louverLamellaWidth, louverMaterialIsLegacy, louverBottomGap, louverTopGap, louverLamellaCount, louverHouseOptionCode,
    idFacade,
    materialSelectionProblems,
    profileTypeFacadeId,
    typeOfCoatingFacadeId,
    sidingTypeFacadeId,
    manufacturerFacadeId,
    colorFacadeId,
    materialSupplierFacade,
    materialFacade,
    formFacade,
    thicknessFacade,
    lamelConcaveSide,
    lamelConcaveSideSelectable,
    lamelWorkingWidthFacade,
    typeOfCoatingFacade,
    colorFacade,
    colorFacadeHex,
    colorFacadeImage,
    coatingFacadeHex,
    coatingFacadeImage,
    reliefFacadeImage,
    reliefFacadeAlongMode,
    reliefFacadeAcrossMode,
    colorFacadeReverseHex,
    colorFacadeReverseImage,
    fenceEdgeFacadeId, fenceEdgeYardId, fenceEdgeOptions,
    facadeButtTrimCode, facadeButtTrimSide, facadeButtTrim, layingFacadeCode, layingYardCode, yardTrimCode, gapYardMm, numberOfSticksYard,
    yardButtTrimCode, yardButtTrimSide, yardButtTrim,
    gapId,
    gapName,
    numberOfSticks,
    idYard,
    profileTypeYardId,
    typeOfCoatingYardId,
    sidingTypeYardId,
    manufacturerYardId,
    colorYardId,
    materialSupplierYard,
    materialYard,
    formYard,
    thicknessYard,
    lamelWorkingWidthYard,
    typeOfCoatingYard,
    colorYard,
    colorYardHex,
    colorYardImage,
    coatingYardHex,
    coatingYardImage,
    reliefYardImage,
    reliefYardAlongMode,
    reliefYardAcrossMode,
    priceRetail,
    priceDealer,
    fieldsFilled,
    isFillSectionIncomplete,
    setCodedBlock,
    updateOrCreateBlock,
    rebuildLockSummaryBlock,
    removeAllBlocksExcept,
    updatePriceBlock,
    loadFromApi,
    fillingSaveBlocked,
    clearFilling,
    resetFacadeFilling,
    resetYardFilling,
    resetFormFields,
    addons,
    addonItems,
    availableSections,
    accessoryCompositionLockVersion,
    applyAccessoryComposition,
    getAccessorySelections,
    replaceAccessorySelectionIds,
    setAccessorySelections,
    setAccessoryGroupProvided,
    setAccessoryGroupInstalled,
    clearAccessorySelections,
    beginAccessorySave,
    isCurrentAccessorySave,
  }
})
