<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, reactive, ref } from 'vue'
import { useWicketDrawingPreview } from '../drawing/wicketDrawingPreview'
import { useWicketStepDraft } from '../wicketStepDraft'
import { formatMillimeters, millimeterInputValue, unchangedMillimeters } from '../../../app/millimeterPresentation'
import { useCalculation } from '../../../composables/useCalculation'
import { getLouverCatalog, getLouverLayout, saveWicketData, recalculate, type LouverMaterial, type LouverLayoutOption } from '../../../app/api/wicket'
import LouverMaterialTable from '../shared/LouverMaterialTable.vue'
import ColorSelectMenu from '../shared/ColorSelectMenu.vue'
const props = defineProps<{ stage: 'material' | 'layout' }>()
const emit = defineEmits<{ (e: 'next'): void; (e: 'back'): void; (e: 'recover', target: 'material' | 'size'): void }>()
const WHOLE_HOUSE_LAMELLAS_DO_NOT_FIT = 1001
const calc = useCalculation()
const materials = ref<LouverMaterial[]>([])
const materialId = ref<number | ''>('')
const colorId = ref<number | ''>('')
const count = ref<number | ''>('')
const bottom = ref(calc.louverBottomGap.value ?? 2)
const top = ref(calc.louverTopGap.value ?? 0)
const houseCode = ref<string | null>(calc.louverHouseOptionCode.value)
const options = ref<LouverLayoutOption[]>([])
const manualOption = ref<LouverLayoutOption | null>(null)
const draftEdited = ref(false)
const validatingManual = ref(false)
const edgeStep = ref<number | string>('')
const exact = reactive({ bottom: bottom.value, top: top.value, edge: undefined as number | undefined })
const edgeSide = ref<'top' | 'bottom'>('bottom')
const matchingProposal = computed(() => options.value.find(item =>
 item.bottomGap === bottom.value && item.topGap === top.value
 && edgeStep.value === (item.edgeStep ?? material.value?.installationStep)
 && (item.edgeStep == null || item.edgeStepSide === edgeSide.value),
))
function invalidateDraft(): void {
 draftEdited.value = true
 revision++
 persisted.value = false
 manualOption.value = null
 houseCode.value = null
 count.value = ''
 error.value = ''
 validatingManual.value = false
}
function editDimension(field: 'bottom' | 'top' | 'edge', event: Event): void {
 const input = event.target as HTMLInputElement
 const value = input.valueAsNumber
 if (field === 'bottom') bottom.value = value
 else if (field === 'top') top.value = value
 else edgeStep.value = input.value === '' ? '' : value
 if (house.value) void previewManual()
}

function validDimension(value: number | string, reference: number | undefined, min: number, max: number): boolean {
 return typeof value === 'number' && value >= min && value <= max
  && (Number.isInteger(value) || unchangedMillimeters(value, reference))
}
function fillDraft(item: LouverLayoutOption): void {
 validatingManual.value = false
 draftEdited.value = false
 bottom.value = item.bottomGap
 top.value = item.topGap
 edgeStep.value = item.edgeStep ?? material.value?.installationStep ?? ''
 edgeSide.value = item.edgeStepSide ?? 'bottom'
 exact.bottom = bottom.value
 exact.top = top.value
 exact.edge = typeof edgeStep.value === 'number' ? edgeStep.value : undefined
}
const topGapRange = computed(() => material.value?.topProfileHeight == null ? undefined : `0–${formatMillimeters(material.value.topProfileHeight)} мм`)
const manualFieldErrors = computed(() => ({
 bottom: !validDimension(bottom.value, exact.bottom, 2, 10),
 top: !validDimension(top.value, exact.top, 0, material.value?.topProfileHeight ?? Infinity),
 step: !validDimension(edgeStep.value, exact.edge, material.value?.minInstallationStep ?? 0, material.value?.installationStep ?? 0),
}))
const plankenOffsetsValid = computed(() =>
 validDimension(bottom.value, exact.bottom, 2, 30) && validDimension(top.value, exact.top, 0, 30),
)
async function previewManual(): Promise<void> {
 if (busy.value || !isCurrent() || !house.value || !material.value) return
 invalidateDraft()
 const proposal = matchingProposal.value
 if (proposal) return
 const token = revision
 const step = Number(edgeStep.value)
 if (Object.values(manualFieldErrors.value).some(Boolean)) {
  error.value = 'Проверьте отступы и крайний шаг в допустимых пределах.'
  return
 }
 validatingManual.value = true
 try {
  const result = await getLouverLayout({ ...calc.getBaseSavePayload(), materialId: material.value.id, louverBottomGap: bottom.value, louverTopGap: top.value, louverHouseEdgeStep: step, louverHouseEdgeStepSide: edgeSide.value })
  if (!isCurrent() || token !== revision) return
  manualOption.value = result.options.find(item => item.houseOptionCode === `manual_${edgeSide.value}`) ?? null
  if (!manualOption.value) error.value = 'Нет допустимой раскладки для указанных значений.'
 } catch (e) {
  if (isCurrent() && token === revision) {
   const code = (e as { response?: { data?: { code?: number } } })?.response?.data?.code
   error.value = message(e)
   if (code === WHOLE_HOUSE_LAMELLAS_DO_NOT_FIT && options.value.length > 0) {
    error.value += ' Можно также выбрать предложенную раскладку.'
   }
  }
 }
 finally { if (isCurrent() && token === revision) validatingManual.value = false }
}
const error = ref('')
const busy = ref(false)
const persisted = ref(false)
const legacyReadOnly = ref(false)
const owner = calc.getCurrentProductRowContext()
const draft = useWicketStepDraft(owner, `louver-${props.stage}`, { materialId, colorId, count, bottom, top, houseCode, edgeStep, edgeSide })
let disposed = false
const isCurrent = () => !disposed && calc.orderId.value === owner.orderId && calc.productRowId.value === owner.productRowId && String(calc.modelId.value) === String(owner.modelId)
onBeforeUnmount(() => { disposed = true; revision++ })
let revision = 0
let saveInFlight = false
const material = computed(() => materials.value.find(item => item.id === Number(materialId.value)))
const house = computed(() => material.value?.layoutCode === 'house')
const layout = computed(() => [...options.value, ...(manualOption.value ? [manualOption.value] : [])].find(item => house.value ? item.houseOptionCode === houseCode.value : item.lamellaCount === Number(count.value)))
useWicketDrawingPreview(() => {
 const selected = material.value
 if (!selected || legacyReadOnly.value) return {}
 const candidate = house.value ? matchingProposal.value ?? manualOption.value ?? layout.value : layout.value
 const color = selected.colors.find(item => item.id === Number(colorId.value))
 const sameAppearance = String(selected.id) === String(calc.idFacade.value)
  && String(color?.id ?? '') === String(calc.colorFacadeId.value ?? '')
 const readyToDraw = selected.layoutCode === 'classic' || !!candidate
 return {
  idFacade: selected.id,
  fillSide: 1,
  raspolozheniyePolotna: 'horizontal',
  louverLayoutCode: selected.layoutCode,
  louverMainStripWidth: selected.mainStripWidth ?? null,
  louverAdditionalStripWidth: selected.additionalStripWidth ?? null,
  louverInstallationStep: selected.installationStep,
  louverTopProfileHeight: selected.topProfileHeight ?? 0,
  louverLamellaWidth: selected.width ?? null,
  louverBottomGap: typeof bottom.value === 'number' ? bottom.value : null,
  louverTopGap: typeof top.value === 'number' ? top.value : null,
  louverLamellaCount: candidate?.lamellaCount ?? null,
  louverDrawingPreview: house.value && candidate ? {
   count: candidate.lamellaCount, bottom: candidate.bottomGap, top: candidate.topGap, code: candidate.houseOptionCode ?? '',
  } : null,
  fillingNeedsRecalculation: !readyToDraw,
  colorFacadeHex: color?.hex ?? (sameAppearance ? calc.colorFacadeHex.value : ''),
  colorFacadeImage: sameAppearance ? calc.colorFacadeImage.value : '',
 }
})
const ready = computed(() => legacyReadOnly.value || !busy.value && !error.value && (material.value?.layoutCode !== 'planken' || plankenOffsetsValid.value) && (house.value && props.stage === 'material' || !!layout.value) && !!material.value?.colors.some(item => item.id === Number(colorId.value)))
const valid = computed(() => ready.value && (legacyReadOnly.value || persisted.value))
let leavingBack = false
function back(): void {
 if (busy.value || !isCurrent()) return
 leavingBack = true
 emit('back')
}
async function validateBeforeLeave(direction?: 'back' | 'forward'): Promise<boolean> {
 if (busy.value || !isCurrent()) return false
 if (direction === 'back') return true
 if (direction === 'forward') return valid.value && !draft.hasChanges()
 if (leavingBack) { leavingBack = false; return true }
 if (house.value && props.stage === 'layout') {
  if (valid.value) return true
  if (Object.values(manualFieldErrors.value).some(Boolean)) return false
  const candidate = matchingProposal.value ?? manualOption.value
  if (validatingManual.value || error.value || !candidate) return false
  accept(candidate)
  await persist()
  return valid.value
 }
 if (!valid.value && material.value && colorId.value && (layout.value || house.value && props.stage === 'material')) await persist()
 return valid.value
}
function recover(target: 'material' | 'size'): void {
 if (busy.value || !isCurrent() || !house.value || props.stage !== 'layout' || draftEdited.value || error.value || options.value.length) return
 leavingBack = true
 emit('recover', target)
}
function houseProposalRows(item: LouverLayoutOption, installationStep: number) {
 const edge = item.edgeStep == null ? [] : [[`Крайний шаг ${item.edgeStepSide === 'top' ? 'сверху' : 'снизу'}`, `${formatMillimeters(item.edgeStep)} мм`]]
 return [
  ['Количество ламелей', `${item.lamellaCount} шт`],
  ['Верхний отступ', `${formatMillimeters(item.topGap)} мм`],
  ...(item.edgeStepSide === 'top' ? edge : []),
  ['Шаг между ламелями', `${formatMillimeters(installationStep)} мм`],
  ...(item.edgeStepSide !== 'top' ? edge : []),
  ['Нижний отступ', `${formatMillimeters(item.bottomGap)} мм`],
 ]
}
function accept(item: LouverLayoutOption): void {
 if (busy.value || !isCurrent()) return
 revision++
 houseCode.value = item.houseOptionCode ?? null
 count.value = item.lamellaCount
 fillDraft(item)
 if (item.houseOptionCode?.startsWith('manual_')) manualOption.value = item
 persisted.value = false
 error.value = ''
}
async function next(): Promise<void> { if (await validateBeforeLeave()) emit('next') }
async function retrySave(): Promise<void> {
 error.value = ''
 await next()
}
defineExpose({ validateBeforeLeave, canRecoverLouverLayout: () => house.value && props.stage === 'layout' && !draftEdited.value && !options.value.length && !error.value && !busy.value && isCurrent() })
function selectMaterial(selected: LouverMaterial): void {
 if (busy.value || Number(materialId.value) === selected.id) return
 materialId.value = selected.id
 bottom.value = exact.bottom = 2
 top.value = exact.top = 0
 exact.edge = undefined
 void changeMaterial()
}
const colorItems = computed(() => (material.value?.colors ?? []).map(color => ({ id: color.id, label: color.name, hex: color.hex })))
function selectColor(value: string | number | undefined): void {
 if (busy.value) return
 colorId.value = value == null ? '' : Number(value)
 persisted.value = false
 error.value = ''
}
function message(e: unknown): string {
 const response = (e as { response?: { data?: { message?: string; error?: string } } })?.response?.data
 return response?.message || response?.error || Object.values((response as { errors?: Record<string, string[]> })?.errors ?? {}).flat()[0] || (e instanceof Error ? e.message : 'Не удалось рассчитать или сохранить жалюзи')
}
async function refreshLayout(restore = false) {
 if (saveInFlight) return
 const token = ++revision
 persisted.value = false
 busy.value = false
 options.value = []
 manualOption.value = null
 error.value = ''
 if (!material.value) return
 if (house.value && props.stage === 'material') {
  if (restore) persisted.value = !!material.value.colors.some(item => item.id === Number(colorId.value))
  return
 }
 if (material.value.layoutCode === 'classic') { bottom.value = 2; top.value = 0 }
 if (material.value.layoutCode === 'planken' && !plankenOffsetsValid.value) {
  error.value = 'Введите целые отступы: нижний 2–30 мм, верхний 0–30 мм.'
  return
 }
 if (!Number.isFinite(bottom.value) || bottom.value < 2 || bottom.value > (house.value ? 10 : 30) || !Number.isFinite(top.value) || top.value < 0 || top.value > (house.value ? 10000 : 30)) {
  error.value = 'Нижний отступ: 2–30 мм; верхний отступ: 0–30 мм'; return
 }
 busy.value = true
 try {
  const result = await getLouverLayout({ ...calc.getBaseSavePayload(), materialId: material.value.id, louverBottomGap: bottom.value, louverTopGap: top.value })
  if (!isCurrent() || token !== revision) return
  options.value = result.options
  if (house.value) {
   const saved = restore && !calc.fillingNeedsRecalculation.value && [...result.options, ...(result.selectedOption ? [result.selectedOption] : [])].find(item => item.houseOptionCode === calc.louverHouseOptionCode.value && item.lamellaCount === calc.louverLamellaCount.value && item.bottomGap === bottom.value && item.topGap === top.value)
   if (saved) { fillDraft(saved); if (saved.houseOptionCode?.startsWith('manual_')) manualOption.value = saved }
   else edgeStep.value = exact.edge = material.value.installationStep
   houseCode.value = saved ? saved.houseOptionCode ?? null : null
   count.value = saved ? saved.lamellaCount : ''
   persisted.value = !!saved && !!material.value.colors.some(item => item.id === Number(colorId.value))
   return
  }
  count.value = restore && result.options.some(item => item.lamellaCount === Number(count.value)) ? Number(count.value) : (result.selectedCount ?? '')
  if (!layout.value) throw new Error('Нет допустимой раскладки жалюзи')
  if (restore) persisted.value = Number(calc.louverLamellaCount.value) === count.value && !!material.value.colors.some(item => item.id === Number(colorId.value))
 } catch (e) { if (isCurrent() && token === revision) error.value = message(e) }
 finally { if (isCurrent() && token === revision) busy.value = false }
}
async function changeMaterial() {
 if (saveInFlight) return
 colorId.value = ''
 houseCode.value = null
 count.value = ''
 await refreshLayout()
}
async function persist(token?: number) {
 if (saveInFlight) return
 token ??= ++revision
 persisted.value = false
 error.value = ''
 const selected = material.value
 const chosen = layout.value
 const color = selected?.colors.find(item => item.id === Number(colorId.value))
 const pendingHouse = house.value && props.stage === 'material'
 if (!selected || (!chosen && !pendingHouse) || !color || (selected.layoutCode === 'planken' && !plankenOffsetsValid.value)) return
 busy.value = true
 saveInFlight = true
 const values = draft.snapshot()
 const bottomOffset = pendingHouse ? 2 : bottom.value
 const topOffset = pendingHouse ? 0 : top.value
 try {
  await saveWicketData({ ...calc.getBaseSavePayload(), idFacade: selected.id, manufacturerFacadeId: selected.manufacturerId, colorFacadeId: color.id,
   louverBottomGap: bottomOffset, louverTopGap: topOffset, louverLamellaCount: pendingHouse ? null : chosen!.lamellaCount, louverHouseOptionCode: house.value && !pendingHouse ? houseCode.value : null,
   fillSide: 1, fillingOrientationCode: 'horizontal', materialFacadeGlob: 'louver' })
  if (!isCurrent() || token !== revision) return
  draft.confirmed(values)
  calc.fillingNeedsRecalculation.value = pendingHouse
  calc.louverMainStripWidth.value = selected.mainStripWidth ?? null
  calc.louverAdditionalStripWidth.value = selected.additionalStripWidth ?? null
  calc.louverInstallationStep.value = selected.installationStep
  calc.louverTopProfileHeight.value = selected.topProfileHeight ?? 0
  calc.louverLayoutCode.value = selected.layoutCode
  calc.louverLamellaWidth.value = selected.width ?? null
  calc.louverMaterialIsLegacy.value = false
  calc.idFacade.value = selected.id
  calc.manufacturerFacadeId.value = selected.manufacturerId
  calc.colorFacadeId.value = color.id
  calc.materialFacade.value = selected.material
  calc.materialSupplierFacade.value = selected.manufacturerName
  calc.formFacade.value = selected.formName
  calc.typeOfCoatingFacade.value = selected.typeOfCoating
  calc.colorFacade.value = color.name
  calc.fillSide.value = 1
  calc.materialFacadeGlob.value = 'louver'
  calc.raspolozheniyePolotna.value = 'horizontal'
  calc.louverBottomGap.value = exact.bottom = bottomOffset
  calc.louverTopGap.value = exact.top = topOffset
  calc.louverLamellaCount.value = pendingHouse ? null : chosen!.lamellaCount
  calc.louverHouseOptionCode.value = house.value && !pendingHouse ? houseCode.value : null
  calc.updateOrCreateBlock('fillingFacade', [
   { paramCode: 'material', name: 'Материал', value: selected.material },
   { paramCode: 'coating', name: 'Тип покрытия', value: selected.typeOfCoating },
   { paramCode: 'color', name: 'Цвет', value: color.name },
   ...(chosen ? [
   { paramCode: 'lamellaCount', name: 'Количество ламелей', value: String(chosen.lamellaCount) },
   { paramCode: 'lamellaLength', name: 'Длина ламели, мм', value: String(chosen.lamellaLength) },
   ] : []),
   ...(chosen && (selected.layoutCode === 'planken' || selected.layoutCode === 'house') ? [
    { paramCode: 'louverBottomGap', name: 'Нижний отступ, мм', value: String(bottomOffset) },
    { paramCode: 'louverTopGap', name: 'Верхний отступ, мм', value: String(topOffset) },
    ...(selected.layoutCode === 'planken' ? [{ paramCode: 'louverGap', name: 'Зазор между ламелями, мм', value: String(chosen.gap) }] : [{ paramCode: 'louverStep', name: 'Шаг, мм', value: String(selected.installationStep) }]),
   ] : []),
   ...(chosen?.edgeStep != null ? [
    { paramCode: 'louverEdgeStep', name: 'Крайний шаг, мм', value: String(chosen.edgeStep) },
    { paramCode: 'louverEdgeStepSide', name: 'Положение крайнего шага', value: chosen.edgeStepSide === 'top' ? 'Сверху' : 'Снизу' },
   ] : []),
  ], 'Заполнение (фасад)')
  if (calc.priceRetail.value && !pendingHouse) {
   const prices = await recalculate({ orderId: Number(calc.number.value), productRowId: calc.getCurrentProductRowContext().productRowId, modelId: calc.modelId.value, model: calc.model.value, productType: calc.productType.value })
   if (!isCurrent() || token !== revision) return
   calc.updatePriceBlock(prices.priceDealer, prices.priceRetail)
  }
  if (isCurrent() && token === revision) persisted.value = true
 } catch (e) { if (isCurrent() && token === revision) error.value = message(e) }
 finally { saveInFlight = false; if (isCurrent() && token === revision) busy.value = false }
}
onMounted(async () => {
 calc.setActivePage(props.stage === 'material' ? 'page2_facade_zhalyuzi' : 'page2_facade_zhalyuzi_layout')
 busy.value = true
 try {
  const catalog = await getLouverCatalog()
  if (!isCurrent()) return
  materials.value = catalog.materials
  if (calc.idFacade.value && calc.louverMaterialIsLegacy.value && !materials.value.some(item => item.id === Number(calc.idFacade.value))) {
   legacyReadOnly.value = true
   return
  }
  if (calc.idFacade.value) {
   materialId.value = Number(calc.idFacade.value)
   colorId.value = calc.colorFacadeId.value ? Number(calc.colorFacadeId.value) : ''
   count.value = calc.louverLamellaCount.value ?? ''
   if (material.value) await refreshLayout(true)
   else error.value = 'Сохранённый материал недоступен для нового расчёта. Выберите материал и цвет.'
  }
  draft.restore()
  if (draft.hasChanges() && material.value) {
   const restored = { count: count.value, houseCode: houseCode.value, edge: edgeStep.value, side: edgeSide.value }
   await refreshLayout(false)
   if (house.value && props.stage === 'layout') {
    const proposal = options.value.find(item => item.houseOptionCode === restored.houseCode
      && item.lamellaCount === restored.count && item.bottomGap === bottom.value && item.topGap === top.value
      && (item.edgeStep ?? material.value?.installationStep) === restored.edge
      && (item.edgeStepSide ?? 'bottom') === restored.side)
    if (proposal) accept(proposal)
    else {
     edgeStep.value = restored.edge
     edgeSide.value = restored.side
     await previewManual()
    }
   } else if (options.value.some(item => item.lamellaCount === restored.count)) {
    count.value = restored.count
   }
  }
 } catch (e) { if (isCurrent()) error.value = message(e) }
 finally { if (isCurrent()) busy.value = false }
})
</script>
<template>
 <div class="flex flex-col gap-4">
  <div class="flex justify-between items-center gap-3">
   <B24Button label="Назад" color="air-secondary" :disabled="busy" @click="back" />
   <h2 class="text-2xl font-bold">{{ stage === 'material' ? 'Жалюзи' : 'Раскладка жалюзи' }}</h2>
   <B24Button data-test="next" label="Далее" color="air-secondary" :disabled="house && stage === 'layout' ? busy || validatingManual || !!error || Object.values(manualFieldErrors).some(Boolean) || (!valid && !manualOption && !matchingProposal) : !ready" @click="next" />
  </div>
  <p v-if="error" role="alert" class="text-red-700">{{ error }}</p>
  <B24Button v-if="error && colorId && (layout || house && stage === 'material')" data-test="retry-save" label="Повторить сохранение" :disabled="busy" @click="retrySave" />
  <B24Button v-if="error && house && stage === 'layout' && !options.length" data-test="retry-preview" label="Повторить расчёт раскладки" color="air-secondary" :disabled="busy" @click="refreshLayout(true)" />
  <div v-if="legacyReadOnly" class="border rounded p-3">
   <p>Сохранённое заполнение — {{ calc.materialFacade.value }} (ID {{ calc.idFacade.value }})</p>
   <p>Цвет — {{ calc.colorFacade.value }}</p>
   <p>Исторический выбор сохранён.</p>
   <B24Button data-test="replace-legacy" label="Выбрать новый материал" @click="legacyReadOnly = false" />
  </div>
  <template v-else>
  <template v-if="stage === 'material'">
   <p v-if="!busy && !material && materials.length" role="alert" class="text-sm text-red-700">Выберите материал заполнения</p>
   <LouverMaterialTable :rows="materials" :selected-id="materialId === '' ? null : Number(materialId)" :loading="busy && !materials.length" :disabled="busy" @select="selectMaterial">
    <template #appearance>
     <div v-if="material" class="flex flex-col gap-2">
      <label class="font-semibold wicket-field-heading">Цвет</label>
      <ColorSelectMenu :model-value="colorId === '' ? undefined : colorId" :items="colorItems" placeholder="Выберите цвет" :disabled="busy" @update:model-value="selectColor" />
      <p v-if="!busy && !colorId" role="alert" class="text-sm text-red-700">Выберите цвет</p>
     </div>
    </template>
   </LouverMaterialTable>
  </template>
  <template v-else-if="material">
   <template v-if="material.layoutCode === 'planken'">
    <label class="flex flex-col gap-1"><span class="wicket-field-heading">Нижний отступ, мм</span> <input data-test="bottom-gap" :disabled="busy" @input="editDimension('bottom', $event)" :value="millimeterInputValue(bottom, exact.bottom)" inputmode="numeric" class="w-full rounded border border-gray-300 bg-white px-3 py-2" type="number" min="2" max="30" step="1" @change="refreshLayout()" /></label>
    <label class="flex flex-col gap-1"><span class="wicket-field-heading">Верхний отступ, мм</span> <input data-test="top-gap" :disabled="busy" @input="editDimension('top', $event)" :value="millimeterInputValue(top, exact.top)" inputmode="numeric" class="w-full rounded border border-gray-300 bg-white px-3 py-2" type="number" min="0" max="30" step="1" @change="refreshLayout()" /></label>
   </template>
   <p v-else-if="material.layoutCode === 'classic'">Нижний зазор 2 мм</p>
   <template v-if="house">
    <div v-if="options.length" class="grid grid-cols-1 gap-3" :class="{ 'sm:grid-cols-2': options.length === 2, 'sm:grid-cols-3': options.length >= 3 }" data-test="house-proposals">
     <div v-for="item in options" :key="item.houseOptionCode" class="flex flex-col gap-3 rounded border border-gray-200 p-3" data-test="house-proposal">
      <h3 class="font-semibold">Предлагаем</h3>
      <dl class="flex flex-col gap-1">
       <div v-for="[label, value] in houseProposalRows(item, material.installationStep)" :key="label" class="flex flex-wrap gap-x-2">
        <dt>{{ label }}</dt>
        <dd>{{ value }}</dd>
       </div>
      </dl>
      <button v-if="matchingProposal === item" type="button" disabled :data-test="'accept-' + item.houseOptionCode"
              class="mt-auto w-full cursor-default rounded-lg bg-green-100 px-3 py-2 font-semibold text-green-800">
       Согласовано
      </button>
      <B24Button v-else class="mt-auto" color="air-primary" :data-test="'accept-' + item.houseOptionCode" label="Согласиться" :disabled="busy" @click="accept(item)" />
     </div>
    </div>
    <div data-test="manual-fields" class="flex flex-col gap-3">
     <label class="flex flex-col gap-1">
      <span class="wicket-field-heading">Количество ламелей, шт</span>
      <input class="w-full rounded border border-gray-300 bg-gray-100 text-gray-700 px-3 py-2" data-test="lamella-count" :value="(matchingProposal ?? manualOption ?? layout)?.lamellaCount ?? '—'" readonly />
     </label>
     <label class="flex flex-col gap-1"><span class="wicket-field-heading">Положение крайнего шага</span> <select class="w-full rounded border border-gray-300 bg-white px-3 py-2" data-test="edge-side" v-model="edgeSide" :disabled="busy" @change="previewManual()"><option value="top">Вверху</option><option value="bottom">Внизу</option></select></label>
     <label class="flex flex-col gap-1"><span class="wicket-field-heading">Верхний отступ, мм</span> <input class="w-full rounded border border-gray-300 bg-white px-3 py-2" data-test="top-gap" :aria-invalid="draftEdited && manualFieldErrors.top" :class="{ '!border-red-600 text-red-700': draftEdited && manualFieldErrors.top }" :value="millimeterInputValue(top, exact.top)" inputmode="numeric" type="number" step="1" min="0" :max="material.topProfileHeight" :placeholder="topGapRange" :disabled="busy" @input="editDimension('top', $event)" /> <span v-if="draftEdited && manualFieldErrors.top" role="alert" class="block text-sm text-red-700">{{ topGapRange ? `Введите целое число в диапазоне ${topGapRange}` : 'Введите целое неотрицательное число' }}</span></label>
     <template v-for="field in edgeSide === 'top' ? ['edge', 'nominal'] : ['nominal', 'edge']" :key="field">
      <label v-if="field === 'edge'" class="flex flex-col gap-1">
       <span class="wicket-field-heading">Крайний шаг {{ edgeSide === 'top' ? 'сверху' : 'снизу' }}, мм</span>
       <input :value="millimeterInputValue(edgeStep, exact.edge)" inputmode="numeric" class="w-full rounded border border-gray-300 bg-white px-3 py-2"
              data-test="edge-step" type="number" step="1" :min="material.minInstallationStep" :max="material.installationStep"
              aria-describedby="louver-edge-step-range" :aria-invalid="draftEdited && manualFieldErrors.step"
              :class="{ '!border-red-600 text-red-700': draftEdited && manualFieldErrors.step }"
              :disabled="busy" @input="editDimension('edge', $event)" />
       <span id="louver-edge-step-range" class="block text-sm"
             :class="draftEdited && manualFieldErrors.step ? 'text-red-700' : 'text-gray-600'"
             :role="draftEdited && manualFieldErrors.step ? 'alert' : undefined">
        Допустимый диапазон: {{ formatMillimeters(material.minInstallationStep) }}–{{ formatMillimeters(material.installationStep) }} мм
        <template v-if="draftEdited && manualFieldErrors.step && typeof edgeStep === 'number' && !Number.isInteger(edgeStep)">
          Введите целое число.
        </template>
       </span>
      </label>
      <label v-else class="flex flex-col gap-1">
       <span class="wicket-field-heading">Шаг между ламелями, мм</span>
       <input class="w-full rounded border border-gray-300 bg-gray-100 text-gray-700 px-3 py-2" data-test="nominal-step" :value="formatMillimeters(material.installationStep)" readonly />
      </label>
     </template>
     <label class="flex flex-col gap-1"><span class="wicket-field-heading">Нижний отступ, мм</span> <input class="w-full rounded border border-gray-300 bg-white px-3 py-2" data-test="bottom-gap" :aria-invalid="draftEdited && manualFieldErrors.bottom" :class="{ '!border-red-600 text-red-700': draftEdited && manualFieldErrors.bottom }" :value="millimeterInputValue(bottom, exact.bottom)" inputmode="numeric" type="number" min="2" max="10" placeholder="2–10 мм" step="1" :disabled="busy" @input="editDimension('bottom', $event)" /> <span v-if="draftEdited && manualFieldErrors.bottom" role="alert" class="block text-sm text-red-700">Введите целое число от 2 до 10 мм</span></label>
     <p v-if="validatingManual" role="status">Проверка раскладки…</p>
    </div>
    <div v-if="!busy && !error && !draftEdited && !options.length">
     <p>Нет допустимой раскладки. Выберите другой материал или измените размеры.</p>
     <B24Button data-test="recover-material" color="air-secondary" label="Выбрать другой материал" @click="recover('material')" />
     <B24Button data-test="recover-size" color="air-secondary" label="Изменить размеры" @click="recover('size')" />
    </div>
   </template>
   <label v-else-if="options.length" class="flex flex-col gap-1">Раскладка
    <select data-test="layout" v-model.number="count" class="w-full rounded border border-gray-300 bg-white px-3 py-2" :disabled="busy" @change="persisted = false; error = ''">
     <option v-for="item in options" :key="item.lamellaCount" :value="item.lamellaCount">{{ item.lamellaCount }} ламелей · {{ material.layoutCode === 'classic' ? 'шаг' : 'зазор' }} {{ formatMillimeters(material.layoutCode === 'classic' ? material.installationStep : item.gap) }} мм{{ item.notRecommended ? ' (не рекомендуется)' : '' }}</option>
    </select>
   </label>
   <p v-if="!house && layout?.note">{{ layout.note }}</p>
  </template>
  <p v-else role="alert">Сначала выберите материал и цвет на предыдущем шаге.</p>
  </template>
  <p v-if="busy" role="status">Сохранение и расчёт…</p>
 </div>
</template>
