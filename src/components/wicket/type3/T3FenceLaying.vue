<script setup lang="ts">
import { formatMillimeters } from '../../../app/millimeterPresentation'
import { useWicketDrawingPreview } from '../drawing/wicketDrawingPreview'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useCalculation } from '../../../composables/useCalculation'
import { getFenceGapOptions, saveWicketData, recalculate } from '../../../app/api/wicket'
import { useWicketStepDraft } from '../wicketStepDraft'
import { fenceLayingPreviewPayload, inheritedYardLaying, applyYardSnapshot } from './fenceLayingState'
import type { FacadeButtTrimSide, FenceGapOption } from '../../../app/api/wicket.types'

const emit = defineEmits<{ next: []; back: [] }>()
const calc = useCalculation()
const mode = ref<'butt' | 'gap' | null>(null)
const trimSide = ref<FacadeButtTrimSide | null>(calc.facadeButtTrimSide.value)
const selectedId = ref<number | null>(null)
const options = ref<FenceGapOption[]>([])
const loading = ref(false)
const yardCleared = ref(false)
const saving = ref(false)
const error = ref('')
let disposed = false
const owner = calc.getCurrentProductRowContext()
const isCurrent = () => !disposed && calc.orderId.value === owner.orderId && calc.productRowId.value === owner.productRowId && String(calc.modelId.value) === String(owner.modelId)
onBeforeUnmount(() => { disposed = true })
const draft = useWicketStepDraft(owner, 'page2_facade_fence_laying', { mode, trimSide, selectedId })
const selected = computed(() => options.value.find(option => option.id === selectedId.value))
const positiveOptions = computed(() => options.value.filter(option => option.gapMm > 0))
const buttTrim = computed(() => mode.value === 'butt' ? selected.value?.buttTrim : undefined)
const sideOptions = computed(() => calc.raspolozheniyePolotna.value === 'horizontal' ? [{ code: 'top' as const, label: 'Сверху' }, { code: 'bottom' as const, label: 'Снизу' }] : [{ code: 'hinge' as const, label: 'Со стороны петель' }, { code: 'lock' as const, label: 'Со стороны замка' }])
const valid = computed(() => buttTrim.value?.mode !== 'unavailable' && (!buttTrim.value?.requiresSide || sideOptions.value.some(side => side.code === trimSide.value)) && !!selected.value && (mode.value === 'butt' ? selected.value.gapMm === 0 : mode.value === 'gap' && selected.value.gapMm > 0))

useWicketDrawingPreview(() => {
  const option = selected.value
  if (!option || !valid.value) return {}
  const trim = buttTrim.value
  const gap = option.gapMm
  const sharedYard = calc.fillSide.value === 2 && mode.value === 'gap'
  const inheritsMaterial = sharedYard && String(calc.idYard.value) !== String(calc.idFacade.value)
  return {
    layingFacadeCode: mode.value,
    gapName: gap,
    numberOfSticks: option.quantity,
    facadeButtTrimCode: trim?.mode === 'unavailable' ? null : trim?.mode ?? null,
    facadeButtTrimSide: trim?.requiresSide ? trimSide.value : null,
    facadeButtTrim: trim ?? null,
    fillingFacadeReady: true,
    ...(sharedYard ? {
      layingYardCode: mode.value,
      gapYardMm: gap,
      thicknessYard: calc.thicknessFacade.value,
      yardTrimCode: gap === calc.gapName.value ? calc.yardTrimCode.value : null,
      fillingYardReady: true,
    } : {}),
    ...(inheritsMaterial ? {
      idYard: calc.idFacade.value,
      colorYardHex: calc.colorFacadeHex.value,
      colorYardImage: calc.colorFacadeImage.value,
      reliefYardImage: calc.reliefFacadeImage.value,
      fenceEdgeYardId: calc.fenceEdgeFacadeId.value,
    } : {}),
  }
})
async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const loadedOptions = await getFenceGapOptions({
      ...fenceLayingPreviewPayload(calc),
      side: 'facade',
      includeButt: true,
      widthFenceFacade: calc.thicknessFacade.value,
      widthFenceYard: calc.thicknessYard.value,
    })
    if (!isCurrent()) return
    options.value = loadedOptions
    const savedGap = calc.gapName.value
    mode.value = calc.layingFacadeCode.value ?? (savedGap == null ? null : savedGap === 0 ? 'butt' : 'gap')
    const restored = savedGap == null ? undefined : options.value.find(option => option.gapMm === savedGap)
    selectedId.value = restored?.id ?? null
    if (restored && !(restored.gapMm === 0 && calc.facadeButtTrimCode.value === null)) {
      calc.gapId.value = restored.id
      calc.numberOfSticks.value = restored.quantity
    }
  } catch {
    options.value = []
    error.value = 'Не удалось загрузить варианты укладки. Повторите загрузку.'
  } finally {
    loading.value = false
  }
}

async function persist(): Promise<boolean> {
  if (loading.value || saving.value || !valid.value || !selected.value) return false
  saving.value = true
  error.value = ''
  const values = draft.snapshot()
  const option = selected.value
  const trimCode = buttTrim.value?.mode === 'unavailable' ? null : buttTrim.value?.mode ?? null
  const payload = { facadeButtTrimCode: trimCode, facadeButtTrimSide: trimCode === 'single' ? trimSide.value : null, layingFacadeCode: mode.value, gapId: option.gapMm === 0 ? null : option.id, gapName: option.gapMm, numberOfSticks: option.quantity }
  try {
    const yardSnapshot = await inheritedYardLaying(calc, mode.value, option.gapMm)
    if (!isCurrent()) return false
    await saveWicketData({ ...calc.getBaseSavePayload(), applySharedFenceLaying: true, ...yardSnapshot, ...payload })
    if (!isCurrent()) return false
    applyYardSnapshot(calc, yardSnapshot)
    yardCleared.value = yardSnapshot.idYard === null
    calc.facadeButtTrimCode.value = payload.facadeButtTrimCode
    calc.facadeButtTrimSide.value = payload.facadeButtTrimSide
    calc.facadeButtTrim.value = buttTrim.value ?? null
    calc.layingFacadeCode.value = mode.value
    calc.gapId.value = option.gapMm === 0 ? null : option.id
    calc.gapName.value = option.gapMm
    calc.numberOfSticks.value = option.quantity
    draft.confirmed(values)
    calc.updateOrCreateBlock('fenceLayingFacade', [
      { paramCode: 'layingMode', name: 'Способ укладки', value: mode.value === 'butt' ? 'Встык' : 'С зазором' },
      { paramCode: 'gapMm', name: 'Зазор, мм', value: String(option.gapMm) },
      { paramCode: 'picketCount', name: 'Количество штакетин', value: String(option.quantity) },
    ], 'Укладка (фасад)')
  } catch {
    error.value = 'Не удалось сохранить способ укладки. Нажмите «Далее», чтобы повторить.'
    return false
  } finally {
    saving.value = false
  }
  if (calc.priceRetail.value) {
    try {
      const result = await recalculate({ ...calc.getCurrentProductRowContext(), productType: calc.productType.value, model: calc.model.value, modelId: calc.modelId.value })
      if (isCurrent()) calc.updatePriceBlock(result.priceDealer, result.priceRetail)
    } catch {
      // Saving succeeded; the wizard also refreshes pricing after navigation.
    }
  }
  return true
}

function changeMode(value: 'butt' | 'gap'): void {
  mode.value = value
  trimSide.value = null
  selectedId.value = value === 'butt' ? options.value.find(option => option.gapMm === 0)?.id ?? null : null
}
function changeTrimSide(side: FacadeButtTrimSide): void {
  trimSide.value = side
}
function changeGap(event: Event): void {
  selectedId.value = Number((event.target as HTMLSelectElement).value) || null
}
function validateBeforeLeave(direction?: 'back' | 'forward'): boolean | Promise<boolean> {
  if (loading.value || saving.value) return false
  if (direction === 'back') return true
  if (direction === 'forward') return valid.value && !draft.hasChanges()
  return persist()
}
function back(): void { emit('back') }
async function next(): Promise<void> {
  if (await persist()) emit('next')
}
defineExpose({ validateBeforeLeave })
onMounted(async () => {
  calc.setActivePage('page2_facade_fence_laying')
  await load()
  if (isCurrent()) draft.restore()
})
</script>

<template>
  <div class="flex flex-col gap-4">
    <div class="sticky top-0 z-10 pb-2 bg-gray-50 border-b border-gray-200 flex items-center justify-between flex-wrap gap-2">
      <B24Button label="Назад" color="air-secondary" :disabled="saving" @click="back" />
      <span class="text-3xl font-bold flex-1 text-center">Фасад — способ укладки</span>
      <B24Button label="Далее" color="air-secondary" :disabled="loading || saving || !valid" @click="next" />
    </div>
    <p v-if="yardCleared" role="status" class="text-center text-sm">Выберите материал двора заново: его ширина должна совпадать с фасадом.</p>
    <p v-if="loading">Загрузка вариантов укладки…</p>
    <div v-if="error" role="alert" class="rounded border border-red-300 bg-red-50 p-3 text-red-700">
      {{ error }}
      <button v-if="!options.length" class="underline ml-2" @click="load">Повторить загрузку</button>
    </div>
    <fieldset :disabled="loading || saving" class="min-w-0 space-y-4">
      <legend class="w-full text-center text-xl font-semibold mb-3 wicket-field-heading">Способ укладки</legend>
      <div class="option-grid wicket-choice-group">
        <label class="lock-card">
          <input type="radio" class="sr-only" name="fenceLaying" data-testid="laying-butt" :checked="mode === 'butt'" :disabled="!options.some(option => option.gapMm === 0)" @change="changeMode('butt')" />
          <div class="card-content"><span class="block text-sm font-semibold text-center">Встык</span></div>
        </label>
        <label class="lock-card">
          <input type="radio" class="sr-only" name="fenceLaying" data-testid="laying-gap" :checked="mode === 'gap'" :disabled="!positiveOptions.length" @change="changeMode('gap')" />
          <div class="card-content"><span class="block text-sm font-semibold text-center">С зазором</span></div>
        </label>
      </div>
      <label v-if="mode === 'gap'" class="laying-details flex flex-col gap-2">
        <span class="font-semibold wicket-field-heading">Зазор между штакетинами</span>
        <select class="rounded border border-gray-300 bg-white px-3 py-2" data-testid="type3-gap-select" :value="selectedId ?? ''" @change="changeGap">
          <option value="">Выберите зазор</option>
          <option v-for="option in positiveOptions" :key="option.id" :value="option.id">{{ formatMillimeters(option.gapMm) }} мм — {{ option.quantity }} шт.</option>
        </select>
      </label>
      <p v-if="buttTrim?.mode === 'both'" class="text-center">Подрезка с двух сторон по {{ formatMillimeters(buttTrim.widthMm) }} мм</p>
      <p v-if="buttTrim?.mode === 'single'" class="text-center">Подрезка с одной стороны {{ formatMillimeters(buttTrim.widthMm) }} мм. Выберите сторону.</p>
      <div v-if="buttTrim?.requiresSide" class="flex justify-center gap-4">
        <label v-for="side in sideOptions" :key="side.code"><input type="radio" name="buttTrimSide" :data-testid="`butt-side-${side.code}`" :checked="trimSide === side.code" @change="changeTrimSide(side.code)" /> {{ side.label }}</label>
      </div>
      <p v-if="buttTrim?.mode === 'unavailable'" role="alert" class="text-red-700">Для текущих размеров укладка встык недоступна. Измените материал или размеры.</p>
      <p v-if="valid" class="text-center">Количество штакетин <strong>{{ selected?.quantity }} шт.</strong></p>
      <p v-if="!loading && !error && !options.length">Для текущих размеров нет допустимых вариантов укладки.</p>
    </fieldset>
  </div>
</template>

<style scoped>
.option-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 12px;
  padding: 4px;
}

@media (min-width: 640px) {
  .option-grid {
    grid-template-columns: repeat(2, 1fr);
    min-width: 350px;
    max-width: 600px;
    margin-inline: auto;
  }
}

.lock-card {
  cursor: pointer;
  border: 2px solid #e5e7eb;
  border-radius: 12px;
  overflow: hidden;
  background: #fff;
  transition: border-color 0.15s ease, box-shadow 0.15s ease, background 0.15s ease;
}

.lock-card:hover {
  border-color: #93c5fd;
}

.lock-card:has(input[type="radio"]:checked) {
  border-color: #3b82f6;
  box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.15);
  background: #eff6ff;
}

.card-content {
  padding: 12px;
}

.lock-card:has(input:focus-visible) {
  outline: 2px solid #2563eb;
  outline-offset: 3px;
}
.lock-card:has(input:disabled),
fieldset:disabled .lock-card {
  cursor: default;
  opacity: 0.6;
}
.laying-details {
  max-width: 600px;
  margin-inline: auto;
}
</style>
