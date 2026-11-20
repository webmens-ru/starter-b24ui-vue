import type { useCalculation } from '../../../composables/useCalculation'
import { getFenceGapOptions } from '../../../app/api/wicket'

type Calculation = ReturnType<typeof useCalculation>
export interface FenceYardSnapshot {
  yardButtTrimCode?: 'none' | 'both' | 'single' | null
  yardButtTrimSide?: 'hinge' | 'lock' | 'top' | 'bottom' | null
  yardTrimCode?: 'none' | 'edge' | null
  layingYardCode: 'butt' | 'gap' | null
  gapYardMm: number | null
  numberOfSticksYard: number | null
  idYard?: null
  widthFenceYard?: null
  materialSupplierYard?: null
  materialYard?: null
  typeOfCoatingYard?: null
  colorYard?: null
  colorYardId?: null
  manufacturerYardId?: null
  fenceEdgeYardId?: null
}

/** Yard inherits facade geometry; changing material must never pick a different gap. */
export async function inheritedYardLaying(
  calc: Calculation, mode: 'butt' | 'gap' | null, gap: number | null,
  facadeWidth: string | number = calc.thicknessFacade.value,
  yardWidth: string | number = calc.thicknessYard.value,
): Promise<FenceYardSnapshot> {
  const yardTrimCode = mode === 'gap' && gap !== null && gap > 0 && gap === calc.gapName.value && Number(facadeWidth) === Number(calc.thicknessFacade.value) && Number(yardWidth) === Number(calc.thicknessYard.value) ? calc.yardTrimCode.value : null
  const preserveButt = mode === 'butt' && gap === 0 && calc.layingYardCode.value === 'butt' && calc.gapYardMm.value === 0 && Number(facadeWidth) === Number(calc.thicknessFacade.value) && Number(yardWidth) === Number(calc.thicknessYard.value)
  const result: FenceYardSnapshot = { yardButtTrimCode: preserveButt ? calc.yardButtTrimCode.value : null, yardButtTrimSide: preserveButt ? calc.yardButtTrimSide.value : null, yardTrimCode, layingYardCode: mode, gapYardMm: gap, numberOfSticksYard: null }
  const clearedAppearance = { colorYardId: null, manufacturerYardId: null, fenceEdgeYardId: null }
  if (!calc.idYard.value) return { ...result, ...clearedAppearance }
  if (mode === 'gap' && Number(facadeWidth) !== Number(yardWidth)) {
    return { ...result, ...clearedAppearance, yardTrimCode: null, idYard: null, widthFenceYard: null, materialSupplierYard: null,
      materialYard: null, typeOfCoatingYard: null, colorYard: null }
  }
  if (gap === null) return result
  const owner = calc.getCurrentProductRowContext()
  const options = await getFenceGapOptions({ ...calc.getFullSavePayload(), side: 'yard', includeButt: true,
    yardTrimCode, layingFacadeCode: mode, gapName: gap, layingYardCode: mode, gapYardMm: gap,
    widthFenceFacade: facadeWidth, widthFenceYard: yardWidth })
  if (calc.orderId.value !== owner.orderId || calc.productRowId.value !== owner.productRowId || String(calc.modelId.value) !== String(owner.modelId)) throw new Error('Расчёт изменился')
  const selected = options.find(option => option.gapMm === gap)
  if (!selected) throw new Error('Материал двора не соответствует укладке фасада')
  if (mode === 'gap' && yardTrimCode === null && selected.yardEdgeTrimAvailable === true) {
    const trimmedOptions = await getFenceGapOptions({ ...calc.getFullSavePayload(), side: 'yard', includeButt: true,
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
  const options = await getFenceGapOptions({ ...calc.getFullSavePayload(), side: 'facade', includeButt: true,
    widthFenceFacade: width, widthFenceYard: calc.thicknessYard.value })
  if (calc.orderId.value !== owner.orderId || calc.productRowId.value !== owner.productRowId || String(calc.modelId.value) !== String(owner.modelId)) throw new Error('Расчёт изменился')
  const selected = options.find(option => option.gapMm === gap)
  calc.gapId.value = selected?.gapMm === 0 ? null : selected?.id ?? null
  calc.gapName.value = selected?.gapMm ?? null
  calc.numberOfSticks.value = selected?.quantity ?? null
}
