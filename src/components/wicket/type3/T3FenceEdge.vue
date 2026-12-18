<script setup lang="ts">
import { useWicketDrawingPreview } from '../drawing/wicketDrawingPreview'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import ColorSelectMenu from '../shared/ColorSelectMenu.vue'
import { useWicketStepDraft } from '../wicketStepDraft'
import { useCalculation } from '../../../composables/useCalculation'
import { saveWicketData } from '../../../app/api/wicket'
const props = defineProps<{ side: 'facade' | 'yard'; embedded?: boolean; disabled?: boolean; material?: number | string }>()
const emit = defineEmits<{ next: []; back: []; busy: [value: boolean] }>()
const calc = useCalculation()
const field = computed(() => props.side === 'yard' ? calc.fenceEdgeYardId : calc.fenceEdgeFacadeId)
const materialId = computed(() => Number(props.material ?? (props.side === 'yard' ? calc.idYard.value : calc.idFacade.value)))
const options = computed(() => {
  const orientation = calc.raspolozheniyePolotna.value
  if (orientation !== 'horizontal' && orientation !== 'vertical') return []
  return calc.fenceEdgeOptions.value.filter(edge => (edge.materialIds ?? []).some(id => Number(id) === materialId.value)
    && Number(orientation === 'horizontal' ? edge.isHorizontal : edge.isVertical) === 1)
})
const confirmedMaterial = props.side === 'yard' ? calc.idYard.value : calc.idFacade.value
const selected = ref<number | null>(materialId.value === Number(confirmedMaterial) && field.value.value != null ? Number(field.value.value) : null)
const edgeValid = computed(() => (selected.value != null && selected.value === Number(field.value.value))
  || !options.value.length || options.value.some(option => Number(option.id) === selected.value))
useWicketDrawingPreview(() => props.side === 'yard'
  ? { fenceEdgeYardId: selected.value }
  : { fenceEdgeFacadeId: selected.value })
const unavailableSelection = computed(() => selected.value != null
  && !options.value.some(option => Number(option.id) === selected.value))
const edgeItems = computed(() => [
  ...(unavailableSelection.value && selected.value != null
    ? [{ id: selected.value, label: 'Сохранённая форма края', disabled: true }]
    : []),
  ...options.value.map(option => ({ id: Number(option.id), label: option.name })),
])
const saving = ref(false)
watch(saving, value => emit('busy', value), { flush: 'sync' })
const error = ref('')
let disposed = false
onBeforeUnmount(() => { disposed = true })
const page = props.side === 'yard' ? 'page2_yard_fence_edge' : 'page2_facade_fence_edge'
const owner = calc.getCurrentProductRowContext()
const draft = useWicketStepDraft(owner, `${page}:${materialId.value}`, { selected })
onMounted(() => {
  if (!props.embedded) calc.setActivePage(page)
  draft.restore()
})
watch(() => [materialId.value, field.value.value], () => {
  selected.value = field.value.value == null ? null : Number(field.value.value)
  error.value = ''
})
const current = () => !disposed && calc.orderId.value === owner.orderId && calc.productRowId.value === owner.productRowId && String(calc.modelId.value) === String(owner.modelId)
async function persist(): Promise<boolean> {
  if (saving.value || props.disabled || !current()) return false
  if (selected.value != null && selected.value === Number(field.value.value)) return true
  if (!options.value.length) return true
  if (!edgeValid.value) {
    error.value = 'Выберите край штакетника.'
    return false
  }
  saving.value = true
  error.value = ''
  try {
    await saveWicketData({ ...calc.getBaseSavePayload(), [props.side === 'yard' ? 'fenceEdgeYardId' : 'fenceEdgeFacadeId']: selected.value })
    if (!current()) return false
    field.value.value = selected.value
    confirmDraft()
    return true
  } catch {
    if (current()) error.value = 'Не удалось сохранить край штакетника. Повторите попытку.'
    return false
  } finally {
    saving.value = false
  }
}
function selectEdge(value: string | number | undefined): void {
  if (value !== undefined) selected.value = Number(value)
}
function confirmDraft(): void { draft.confirmed(draft.snapshot()) }
async function next(): Promise<void> { if (await persist()) emit('next') }
function back(): void { emit('back') }
defineExpose({
  selected, edgeValid, confirmDraft, hasChanges: draft.hasChanges,
  validateBeforeLeave: (direction?: 'back' | 'forward') => direction === 'back'
    || (direction === 'forward' ? !draft.hasChanges() : persist()),
})
</script>

<template>
  <div>
    <div v-if="!embedded" class="sticky top-0 z-10 pb-2 bg-gray-50 border-b border-gray-200 flex items-center justify-between flex-wrap gap-2 mb-5">
      <B24Button label="Назад" color="air-secondary" :disabled="saving" @click="back" />
      <h2 class="text-3xl font-bold flex-1 text-center">{{ side === 'yard' ? 'Двор' : 'Фасад' }} — край штакетника</h2>
      <B24Button label="Далее" color="air-secondary" :disabled="saving || disabled || !edgeValid" @click="next" />
    </div>
    <div class="flex min-w-0 flex-col gap-1.5 px-1 py-2" :class="{ 'max-w-[600px] mx-auto': !embedded }">
      <label :for="`fence-edge-${side}`" class="font-semibold wicket-field-heading">Форма края</label>
      <ColorSelectMenu
        :id="`fence-edge-${side}`"
        aria-label="Форма края"
        :model-value="selected ?? undefined"
        :items="edgeItems"
        placeholder="Не выбран"
        :search-input="{ placeholder: 'Поиск' }"
        :disabled="saving || disabled || !options.length"
        @update:model-value="selectEdge"
      />
      <p v-if="error" role="alert" class="text-red-600">{{ error }}</p>
      <p v-if="!options.length">Для выбранного типа штакетника и направления нет доступных форм края.</p>
      <p v-if="unavailableSelection" role="status">Сохранённый край недоступен для нового выбора. Можно оставить его в этом заказе или выбрать другой вариант.</p>
    </div>
  </div>
</template>
