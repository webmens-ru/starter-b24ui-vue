import type { useCalculation } from '../../../composables/useCalculation'
import { getFenceGapOptions } from '../../../app/api/wicket'
import { canonicalizeWicketRootSavePayload } from '../../../app/api/wicketRootSavePayload'

type Calculation = ReturnType<typeof useCalculation>
export function fenceLayingPreviewPayload(calc: Calculation) {
  return canonicalizeWicketRootSavePayload({
    ...calc.getCurrentProductRowContext(),
    widthProyema: calc.widthProyema.value,
    heightProyema: calc.heightProyema.value,
    clearanceProyema: calc.clearanceProyema.value,
    ...(calc.hasStolby.value === null ? {} : { hasStolby: calc.hasStolby.value }),
    stolbId: calc.stolbId.value || null,
    peremichkaPolozheniyeId: calc.peremichkaPolozheniyeId.value || null,
    assortmentJumperId: calc.assortmentJumperId.value || null,
    shieldType: calc.shieldType.value,
    raspolozheniyePolotna: calc.raspolozheniyePolotna.value,
    heightTopPart: calc.heightTopPart.value,
    heightLowerPart: calc.heightLowerPart.value,
    widthSidePart: calc.widthSidePart.value,
    netWidthProviderTop: calc.netWidthProviderTop.value,
    netWidthProviderLower: calc.netWidthProviderLower.value,
    netWidthProviderSide: calc.netWidthProviderSide.value,
    idFacade: calc.idFacade.value || null,
    idYard: calc.idYard.value || null,
    widthFenceFacade: calc.thicknessFacade.value,
    widthFenceYard: calc.thicknessYard.value,
    gapName: calc.gapName.value,
    gapYardMm: calc.gapYardMm.value,
    layingFacadeCode: calc.layingFacadeCode.value,
    layingYardCode: calc.layingYardCode.value,
    yardTrimCode: calc.yardTrimCode.value,
    facadeButtTrimCode: calc.facadeButtTrimCode.value,
    facadeButtTrimSide: calc.facadeButtTrimSide.value,
    yardButtTrimCode: calc.yardButtTrimCode.value,
    yardButtTrimSide: calc.yardButtTrimSide.value,
  })
}

export interface FenceYardSnapshot {
  yardButtTrimCode?: 'none' | 'both' | 'single' | null
  yardButtTrimSide?: 'hinge' | 'lock' | 'top' | 'bottom' | null
  yardTrimCode?: 'none' | 'edge' | null
  layingYardCode: 'butt' | 'gap' | null
  gapYardMm: number | null
  numberOfSticksYard: number | null
  idYard?: string | number | null
  widthFenceYard?: string | number | null
  materialSupplierYard?: string | null
  materialYard?: string | null
  typeOfCoatingYard?: string | null
  colorYard?: string | null
  colorYardId?: string | number | null
  manufacturerYardId?: string | number | null
  fenceEdgeYardId?: number | null
}

/** Yard inherits facade geometry; changing material must never pick a different gap. */
export async function inheritedYardLaying(
  calc: Calculation, mode: 'butt' | 'gap' | null, gap: number | null,
  facadeWidth: string | number = calc.thicknessFacade.value,
  yardWidth: string | number = calc.thicknessYard.value,
): Promise<FenceYardSnapshot> {
  const inheritedMaterial: Partial<FenceYardSnapshot> = {}
  if (calc.fillSide.value === 2 && mode === 'gap' && gap !== null && gap > 0 && calc.idFacade.value) {
    if (String(calc.idYard.value) !== String(calc.idFacade.value)) {
      calc.yardTrimCode.value = null
      calc.idYard.value = calc.idFacade.value
      calc.thicknessYard.value = String(facadeWidth)
      calc.materialYard.value = calc.materialFacade.value
      calc.materialSupplierYard.value = calc.materialSupplierFacade.value
      calc.manufacturerYardId.value = calc.manufacturerFacadeId.value
      calc.typeOfCoatingYard.value = calc.typeOfCoatingFacade.value
      calc.formYard.value = calc.formFacade.value
      calc.reliefYardImage.value = calc.reliefFacadeImage.value
      calc.colorYardId.value = calc.colorFacadeId.value
      calc.colorYard.value = calc.colorFacade.value
      calc.colorYardHex.value = calc.colorFacadeHex.value
      calc.colorYardImage.value = calc.colorFacadeImage.value
      calc.fenceEdgeYardId.value = calc.fenceEdgeFacadeId.value
    }
    if (calc.colorYardId.value == null) {
      calc.colorYardId.value = calc.colorFacadeId.value
      calc.colorYard.value = calc.colorFacade.value
      calc.colorYardHex.value = calc.colorFacadeHex.value
      calc.colorYardImage.value = calc.colorFacadeImage.value
    }
    if (calc.fenceEdgeYardId.value == null) calc.fenceEdgeYardId.value = calc.fenceEdgeFacadeId.value
    calc.thicknessYard.value = String(facadeWidth)
    yardWidth = facadeWidth
    Object.assign(inheritedMaterial, {
      idYard: calc.idFacade.value, widthFenceYard: facadeWidth,
      materialYard: calc.materialYard.value, materialSupplierYard: calc.materialSupplierYard.value,
      manufacturerYardId: calc.manufacturerYardId.value, typeOfCoatingYard: calc.typeOfCoatingYard.value,
      colorYard: calc.colorYard.value, colorYardId: calc.colorYardId.value, fenceEdgeYardId: calc.fenceEdgeYardId.value,
    })
  }
  const yardTrimCode = mode === 'gap' && gap !== null && gap > 0 && gap === calc.gapName.value && Number(facadeWidth) === Number(calc.thicknessFacade.value) && Number(yardWidth) === Number(calc.thicknessYard.value) ? calc.yardTrimCode.value : null
  const preserveButt = mode === 'butt' && gap === 0 && calc.layingYardCode.value === 'butt' && calc.gapYardMm.value === 0 && Number(facadeWidth) === Number(calc.thicknessFacade.value) && Number(yardWidth) === Number(calc.thicknessYard.value)
  const result: FenceYardSnapshot = { ...inheritedMaterial, yardButtTrimCode: preserveButt ? calc.yardButtTrimCode.value : null, yardButtTrimSide: preserveButt ? calc.yardButtTrimSide.value : null, yardTrimCode, layingYardCode: mode, gapYardMm: gap, numberOfSticksYard: null }
  const clearedAppearance = { colorYardId: null, manufacturerYardId: null, fenceEdgeYardId: null }
  if (!calc.idYard.value) return { ...result, ...clearedAppearance }
  if (mode === 'gap' && Number(facadeWidth) !== Number(yardWidth)) {
    return { ...result, ...clearedAppearance, yardTrimCode: null, idYard: null, widthFenceYard: null, materialSupplierYard: null,
      materialYard: null, typeOfCoatingYard: null, colorYard: null }
  }
  if (gap === null) return result
  const owner = calc.getCurrentProductRowContext()
  const options = await getFenceGapOptions({ ...fenceLayingPreviewPayload(calc), side: 'yard', includeButt: true,
    yardTrimCode, layingFacadeCode: mode, gapName: gap, layingYardCode: mode, gapYardMm: gap,
    widthFenceFacade: facadeWidth, widthFenceYard: yardWidth })
  if (calc.orderId.value !== owner.orderId || calc.productRowId.value !== owner.productRowId || String(calc.modelId.value) !== String(owner.modelId)) throw new Error('Расчёт изменился')
  const selected = options.find(option => option.gapMm === gap)
  if (!selected) throw new Error('Материал двора не соответствует укладке фасада')
  if (mode === 'gap' && yardTrimCode === null && selected.yardEdgeTrimAvailable === true) {
    const trimmedOptions = await getFenceGapOptions({ ...fenceLayingPreviewPayload(calc), side: 'yard', includeButt: true,
      yardTrimCode: 'edge', layingFacadeCode: mode, gapName: gap, layingYardCode: mode, gapYardMm: gap,
      widthFenceFacade: facadeWidth, widthFenceYard: yardWidth })
    if (calc.orderId.value !== owner.orderId || calc.productRowId.value !== owner.productRowId || String(calc.modelId.value) !== String(owner.modelId)) throw new Error('Расчёт изменился')
    const trimmed = trimmedOptions.find(option => option.gapMm === gap)
    if (!trimmed) throw new Error('Подрезка двора недоступна')
    return { ...result, yardTrimCode: 'edge', numberOfSticksYard: trimmed.quantity }
  }
  return { ...result, numberOfSticksYard: selected.quantity }
}

export function applyYardSnapshot(calc: Calculation, snapshot: FenceYardSnapshot): void {
  if (snapshot.idYard !== undefined && snapshot.idYard !== null) {
    calc.updateOrCreateBlock('fillingYard', [
      { paramCode: 'materialManufacturer', name: 'Производитель материала', value: calc.materialSupplierYard.value },
      { paramCode: 'material', name: 'Материал', value: calc.materialYard.value },
      { paramCode: 'fenceWidth', name: 'Ширина штакетника', value: String(calc.thicknessYard.value) },
      { paramCode: 'coating', name: 'Тип покрытия', value: calc.typeOfCoatingYard.value },
      { paramCode: 'color', name: 'Цвет', value: calc.colorYard.value },
    ], 'Заполнение (двор)')
  }
  if (snapshot.yardButtTrimCode !== undefined) { calc.yardButtTrimCode.value = snapshot.yardButtTrimCode; calc.yardButtTrimSide.value = snapshot.yardButtTrimSide ?? null; if (snapshot.yardButtTrimCode === null) calc.yardButtTrim.value = null }
  if (snapshot.yardTrimCode !== undefined) calc.yardTrimCode.value = snapshot.yardTrimCode
  if (snapshot.idYard === null || snapshot.gapYardMm === null || snapshot.gapYardMm === 0) calc.yardTrimCode.value = null
  calc.layingYardCode.value = snapshot.layingYardCode
  calc.gapYardMm.value = snapshot.gapYardMm
  calc.numberOfSticksYard.value = snapshot.numberOfSticksYard
  if (calc.yardTrimCode.value === null) calc.data.value = calc.data.value.filter(block => block.blockCode !== 'yardFenceTrim')
  if (snapshot.idYard === null || !calc.idYard.value) {
    calc.colorYardId.value = null
    calc.manufacturerYardId.value = null
    calc.fenceEdgeYardId.value = null
    calc.colorYardHex.value = ''
    calc.colorYardImage.value = ''
    calc.idYard.value = ''
    calc.thicknessYard.value = ''
    calc.materialSupplierYard.value = ''
    calc.materialYard.value = ''
    calc.typeOfCoatingYard.value = ''
    calc.colorYard.value = ''
    calc.data.value = calc.data.value.filter(block => block.blockCode !== 'fillingYard' && block.blockCode !== 'fenceLayingYard')
  } else if (snapshot.gapYardMm === null) {
    calc.data.value = calc.data.value.filter(block => block.blockCode !== 'fenceLayingYard')
  } else if (calc.idYard.value) {
    calc.updateOrCreateBlock('fenceLayingYard', [
      { paramCode: 'layingMode', name: 'Способ укладки', value: snapshot.layingYardCode === 'butt' ? 'Встык' : 'С зазором' },
      { paramCode: 'gapMm', name: 'Зазор, мм', value: String(snapshot.gapYardMm) },
      ...(snapshot.numberOfSticksYard === null ? [] : [{ paramCode: 'picketCount', name: 'Количество штакетин', value: String(snapshot.numberOfSticksYard) }]),
    ], 'Укладка (двор)')
  }
}

export async function reconcileFacadeLaying(calc: Calculation, width: string | number): Promise<void> {
  const gap = calc.gapName.value
  if (gap === null || Number(calc.thicknessFacade.value) === Number(width)) return
  calc.yardTrimCode.value = null
  calc.yardButtTrimCode.value = null
  calc.yardButtTrimSide.value = null
  calc.yardButtTrim.value = null
  calc.facadeButtTrimCode.value = null
  calc.facadeButtTrimSide.value = null
  calc.facadeButtTrim.value = null
  if (calc.layingFacadeCode.value === 'butt') {
    calc.layingFacadeCode.value = null
    calc.gapName.value = null
    calc.gapId.value = null
    calc.numberOfSticks.value = null
    return
  }
  const owner = calc.getCurrentProductRowContext()
  const options = await getFenceGapOptions({ ...fenceLayingPreviewPayload(calc), side: 'facade', includeButt: true,
    widthFenceFacade: width, widthFenceYard: calc.thicknessYard.value })
  if (calc.orderId.value !== owner.orderId || calc.productRowId.value !== owner.productRowId || String(calc.modelId.value) !== String(owner.modelId)) throw new Error('Расчёт изменился')
  const selected = options.find(option => option.gapMm === gap)
  calc.gapId.value = selected?.gapMm === 0 ? null : selected?.id ?? null
  calc.gapName.value = selected?.gapMm ?? null
  calc.numberOfSticks.value = selected?.quantity ?? null
}
