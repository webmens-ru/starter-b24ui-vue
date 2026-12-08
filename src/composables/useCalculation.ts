import { additionalPenModeHasNote } from '../components/wicket/additionalPenModes'
import { coverStripError, coverStripWire } from '../components/wicket/coverStripState'
import { storeToRefs } from 'pinia'
import { computed } from 'vue'
import { useWicketWizardStore } from '../stores/wicket/wicketWizardStore'
import { useWicketFormStore } from '../stores/wicket/wicketFormStore'
import type { ProductRowContext, WicketSavePayload } from '../app/api/wicket.types'
import type { WicketAccessoryCompositionPayload } from '../app/api/wicket.types'
import { saveWicketAccessoryComposition as persistWicketAccessoryComposition } from '../app/api/wicket'
import { canonicalizeWicketRootSavePayload } from '../app/api/wicketRootSavePayload'

export type { CalcBlock } from '../stores/wicket/types'

/**
 * Фасад для экранов калитки: сессия мастера (`wicket-wizard`) + поля формы (`wicket-form`).
 * Сохраняет прежний API `useCalculation()` для компонентов.
 */
export function useCalculation() {
  const wizard = useWicketWizardStore()
  const form = useWicketFormStore()

  function isPositiveInteger(value: number | null): value is number {
    return value !== null && Number.isInteger(value) && value > 0
  }

  function getBaseSavePayload(): {
    orderId: number
    productRowId: number
    /** API Yii ожидает строку (см. BaseModelController::validateBasePayload). */
    modelId: string
    reachedStep: string
    visitedPages: string
    manufacturerFacadeId: string | number | null
    colorFacadeId: string | number | null
    manufacturerYardId: string | number | null
    colorYardId: string | number | null
  } {
    const orderId = wizard.orderId
    const productRowId = wizard.productRowId
    const modelId = String(wizard.modelId ?? '').trim()
    if (!isPositiveInteger(orderId)) {
      throw new Error('Не указан корректный orderId текущей позиции.')
    }
    if (!isPositiveInteger(productRowId)) {
      throw new Error('Не указан корректный productRowId текущей позиции.')
    }
    if (modelId === '') {
      throw new Error('Не указан modelId текущей позиции.')
    }

    return {
      orderId,
      productRowId,
      modelId,
      reachedStep: wizard.activePage === 'page_priming' ? 'page_painting' : wizard.activePage,
      visitedPages: JSON.stringify(wizard.visitedPages),
      manufacturerFacadeId: form.manufacturerFacadeId,
      colorFacadeId: form.colorFacadeId,
      manufacturerYardId: form.manufacturerYardId,
      colorYardId: form.colorYardId,
    }
  }

  function getCurrentProductRowContext(): ProductRowContext {
    const { orderId, productRowId, modelId } = getBaseSavePayload()
    return { orderId, productRowId, modelId }
  }

  function getFullSavePayload(): WicketSavePayload {
    const coverError = coverStripError(form.coverStripDrafts)
    if (coverError) throw new TypeError(coverError)
    const supplierPayload = String(wizard.modelId) === '2'
      ? {}
      : {
          materialSupplierFacade: form.materialSupplierFacade,
          materialSupplierYard: form.materialSupplierYard,
        }

    return canonicalizeWicketRootSavePayload({
      ...getBaseSavePayload(),
      coverStrips: coverStripWire(form.coverStripDrafts),
      ...supplierPayload,
      providesMaterial: form.providesMaterial,
      providesPaintCode: form.providesPaintCode,
      doesPaintingFrameCode: form.doesPaintingFrameCode,
      providesPaint: form.providesPaint,
      doesPaintingFrame: form.doesPaintingFrame,
      doesAssembly: form.doesAssembly,
      fillSide: form.fillSide,
      materialFacadeGlob: form.materialFacadeGlob,
      materialYardGlob: form.materialYardGlob,
      ...(form.hasStolby === null ? {} : { hasStolby: form.hasStolby }),
      stolbId: form.stolbId || null,
      openingOptionId: form.openingOptionId,
      peremichkaPolozheniyeId: form.peremichkaPolozheniyeId || null,
      assortmentJumperId: form.assortmentJumperId || null,
      shieldType: form.shieldType,
      paintId: form.paintId,
      paintColorId: form.paintColorId,
      colorShieldNote: form.colorShieldNote,
      primerId: form.primerId,
      heightTopPart: form.heightTopPart,
      heightLowerPart: form.heightLowerPart,
      widthSidePart: form.widthSidePart,
      grilleLocation: form.grilleLocation,
      assortmentSideGrilleNetId: form.assortmentSideGrilleNetId || null,
      assortmentHeightUpperNetId: form.assortmentHeightUpperNetId || null,
      assortmentHeightLowerNetId: form.assortmentHeightLowerNetId || null,
      netWidthProviderTop: form.netWidthProviderTop,
      netWidthProviderLower: form.netWidthProviderLower,
      netWidthProviderSide: form.netWidthProviderSide,
      raspolozheniyePolotna: form.raspolozheniyePolotna,
      widthProyema: form.widthProyema,
      heightProyema: form.heightProyema,
      clearanceProyema: form.clearanceProyema,
      openingNote: form.openingNote.trim() || null,
      sostoyaniyeProyema: form.sostoyaniyeProyema,
      lockSetId: form.lockSetId,
      providesLock: form.providesLock || null,
      lockInstaller: form.lockInstaller || null,
      lockPenId: form.lockPenId,
      lockPenMaterialItemId: form.lockPenMaterialItemId,
      lockPenColorId: form.lockPenColorId,
      isTherePen: form.isTherePen,
      isTherePenName: form.isTherePenName,
      penProvided: form.penProvided,
      penInstalled: form.penInstalled,
      penColorId: form.penColorId,
      additionalPenMaterialItemId: form.additionalPenMaterialItemId,
      additionalPenStreetMaterialItemId: form.additionalPenStreetMaterialItemId,
      additionalPenYardMaterialItemId: form.additionalPenYardMaterialItemId,
      additionalPenSidesConfigured: form.additionalPenSidesConfigured,
      additionalPenStreetMode: form.additionalPenStreetMode,
      additionalPenYardMode: form.additionalPenYardMode,
      additionalPenStreetNote: additionalPenModeHasNote(form.additionalPenStreetMode) ? form.additionalPenStreetNote.trim() || null : null,
      additionalPenYardNote: additionalPenModeHasNote(form.additionalPenYardMode) ? form.additionalPenYardNote.trim() || null : null,
      additionalPenStreetId: form.additionalPenStreetId,
      additionalPenStreetColorId: form.additionalPenStreetColorId,
      additionalPenYardId: form.additionalPenYardId,
      additionalPenYardColorId: form.additionalPenYardColorId,
      additionalPenId: form.additionalPenId,
      ...(String(wizard.modelId) === '6' ? { louverBottomGap: form.louverBottomGap, louverTopGap: form.louverTopGap, louverLamellaCount: form.louverLamellaCount, louverHouseOptionCode: form.louverHouseOptionCode } : {}),
      idFacade: form.idFacade || null,
      manufacturerFacadeId: form.manufacturerFacadeId,
      colorFacadeId: form.colorFacadeId,
      materialFacade: form.materialFacade,
      formFacade: form.formFacade,
      thicknessFacade: form.thicknessFacade,
      typeOfCoatingFacade: form.typeOfCoatingFacade,
      colorFacade: form.colorFacade,
      ...(String(wizard.modelId) === '3' ? { fenceEdgeFacadeId: form.fenceEdgeFacadeId, fenceEdgeYardId: form.fenceEdgeYardId, yardButtTrimCode: form.yardButtTrimCode, yardButtTrimSide: form.yardButtTrimSide, facadeButtTrimCode: form.facadeButtTrimCode, facadeButtTrimSide: form.facadeButtTrimSide, layingFacadeCode: form.layingFacadeCode, layingYardCode: form.layingYardCode, yardTrimCode: form.yardTrimCode, gapYardMm: form.gapYardMm, numberOfSticksYard: form.numberOfSticksYard } : {}),
      gapId: form.gapId,
      gapName: form.gapName,
      numberOfSticks: form.numberOfSticks,
      idYard: form.idYard || null,
      manufacturerYardId: form.manufacturerYardId,
      colorYardId: form.colorYardId,
      materialYard: form.materialYard,
      formYard: form.formYard,
      thicknessYard: form.thicknessYard,
      typeOfCoatingYard: form.typeOfCoatingYard,
      colorYard: form.colorYard,
    })
  }

  function getAccessoryCompositionPayload(): WicketAccessoryCompositionPayload {
    const { orderId, productRowId } = getCurrentProductRowContext()
    const lockVersion = form.accessoryCompositionLockVersion
    if (!isPositiveInteger(lockVersion)) {
      throw new Error('Версия состава комплектующих не загружена.')
    }
    return { orderId, productRowId, lockVersion, ...form.getAccessorySelections() }
  }

  async function saveAccessoryComposition(): Promise<void> {
    const payload = getAccessoryCompositionPayload()
    const generation = form.beginAccessorySave()
    const response = await persistWicketAccessoryComposition(payload)
    if (
      form.isCurrentAccessorySave(generation)
      && wizard.orderId === payload.orderId
      && wizard.productRowId === payload.productRowId
    ) {
      form.applyAccessoryComposition(response)
    }
  }

  function reset() {
    wizard.resetSession()
    form.resetFormFields()
  }

  return {
    ...storeToRefs(wizard),
    ...storeToRefs(form),
    // Чертежи видят текущий предпросмотр; запись цвета относится к подтверждённому выбору.
    colorShieldHex: computed({
      get: () => form.colorShieldPreviewHex ?? form.colorShieldHex,
      set: (value: string) => { form.colorShieldHex = value },
    }),
    setActivePage: wizard.setActivePage,
    isPageAccessible: wizard.isPageAccessible,
    getBaseSavePayload,
    markFillingForRecalculation: form.markFillingForRecalculation,
    invalidateFillingPreview: form.invalidateFillingPreview,
    beginCoverStripMutation: () => form.beginCoverStripMutation(getCurrentProductRowContext()),
    getCurrentProductRowContext,
    getFullSavePayload,
    getAccessoryCompositionPayload,
    getAccessorySelections: form.getAccessorySelections,
    rebuildLockSummaryBlock: form.rebuildLockSummaryBlock,
    saveAccessoryComposition,
    applyAccessoryComposition: form.applyAccessoryComposition,
    replaceAccessorySelectionIds: form.replaceAccessorySelectionIds,
    setAccessorySelections: form.setAccessorySelections,
    setAccessoryGroupProvided: form.setAccessoryGroupProvided,
    setAccessoryGroupInstalled: form.setAccessoryGroupInstalled,
    clearAccessorySelections: form.clearAccessorySelections,
    loadFromApi: form.loadFromApi,
    clearFilling: form.clearFilling,
    resetFacadeFilling: form.resetFacadeFilling,
    resetYardFilling: form.resetYardFilling,
    reset,
    setCodedBlock: form.setCodedBlock,
    updateOrCreateBlock: form.updateOrCreateBlock,
    removeAllBlocksExcept: form.removeAllBlocksExcept,
    updatePriceBlock: form.updatePriceBlock,
  }
}
