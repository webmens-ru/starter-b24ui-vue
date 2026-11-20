<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useCalculation } from '../../../composables/useCalculation'
import { saveWicketData } from '../../../app/api/wicket'
const props = defineProps<{ side: 'facade' | 'yard'; embedded?: boolean; disabled?: boolean }>()
const emit = defineEmits<{ next: []; back: []; busy: [value: boolean] }>()
const calc = useCalculation()
const field = computed(() => props.side === 'yard' ? calc.fenceEdgeYardId : calc.fenceEdgeFacadeId)
const materialId = computed(() => Number(props.side === 'yard' ? calc.idYard.value : calc.idFacade.value))
const options = computed(() => {
  const orientation = calc.raspolozheniyePolotna.value
  if (orientation !== 'horizontal' && orientation !== 'vertical') return []
  return calc.fenceEdgeOptions.value.filter(edge => (edge.materialIds ?? []).some(id => Number(id) === materialId.value)
    && Number(orientation === 'horizontal' ? edge.isHorizontal : edge.isVertical) === 1)
})
const selected = ref<number | null>(field.value.value == null ? null : Number(field.value.value))
const saving = ref(false)
watch(saving, value => emit('busy', value), { flush: 'sync' })
const error = ref('')
let disposed = false
let backRequested = false
onBeforeUnmount(() => { disposed = true })
onMounted(() => { if (!props.embedded) calc.setActivePage(props.side === 'yard' ? 'page2_yard_fence_edge' : 'page2_facade_fence_edge') })
watch(() => [materialId.value, field.value.value], () => {
  selected.value = field.value.value == null ? null : Number(field.value.value)
  error.value = ''
})
const owner = calc.getCurrentProductRowContext()
const current = () => !disposed && calc.orderId.value === owner.orderId && calc.productRowId.value === owner.productRowId && String(calc.modelId.value) === String(owner.modelId)
async function persist(): Promise<boolean> {
  if (saving.value || props.disabled || !current()) return false
  if (selected.value != null && selected.value === Number(field.value.value)) return true
  if (!options.value.length) return true
  if (!options.value.some(option => Number(option.id) === selected.value)) {
    error.value = 'Выберите край штакетника.'
    return false
  }
  saving.value = true
  error.value = ''
  try {
    await saveWicketData({ ...calc.getBaseSavePayload(), [props.side === 'yard' ? 'fenceEdgeYardId' : 'fenceEdgeFacadeId']: selected.value })
    if (!current()) return false
    field.value.value = selected.value
    return true
  } catch {
    if (current()) error.value = 'Не удалось сохранить край штакетника. Повторите попытку.'
    return false
  } finally {
    saving.value = false
  }
}
async function next(): Promise<void> { if (await persist()) emit('next') }
function back(): void { backRequested = true; emit('back') }
defineExpose({ validateBeforeLeave: () => {
  if (backRequested) { backRequested = false; return true }
  return persist()
} })
</script>

<template>
  <div>
    <div v-if="!embedded" class="sticky top-0 z-10 pb-2 bg-gray-50 border-b border-gray-200 flex items-center justify-between flex-wrap gap-2 mb-5">
      <B24Button label="Назад" color="air-secondary" :disabled="saving" @click="back" />
      <h2 class="text-3xl font-bold flex-1 text-center">{{ side === 'yard' ? 'Двор' : 'Фасад' }} — край штакетника</h2>
      <B24Button label="Далее" color="air-secondary" :disabled="saving" @click="next" />
    </div>
    <div :class="embedded ? 'edge-inline' : 'max-w-[600px] mx-auto'">
      <p v-if="embedded" class="font-semibold mb-2">Форма края</p>
      <p v-if="error" role="alert" class="text-red-600 mb-4">{{ error }}</p>
      <p v-if="!options.length">Для выбранного типа штакетника и направления нет доступных форм края.</p>
      <p v-if="selected != null && !options.some(option => Number(option.id) === selected)" role="status">Сохранённый край недоступен для нового выбора. Можно оставить его в этом заказе или выбрать другой вариант.</p>
      <div class="flex flex-wrap gap-3">
        <label v-for="option in options" :key="option.id" class="edge-choice" :class="{ selected: selected === Number(option.id) }">
          <input v-model="selected" class="sr-only" type="radio" :value="Number(option.id)" :disabled="saving || disabled" :name="`edge-${side}`" @change="persist">
          <img v-if="option.maskFile" :src="option.maskFile" alt="" class="edge-preview">
          <span class="text-sm font-semibold text-center">{{ option.name }}</span>
        </label>
      </div>
    </div>
  </div>
</template>
<style scoped>
.edge-choice {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 12px;
  background: #fff;
  border: 2px solid #e5e7eb;
  border-radius: 12px;
  cursor: pointer;
  transition: border-color 0.15s ease, box-shadow 0.15s ease, background 0.15s ease;
}
.edge-choice:hover { border-color: #93c5fd; }
.edge-choice.selected {
  border-color: #3b82f6;
  background: #eff6ff;
  box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.15);
}
.edge-choice:has(input:focus-visible) {
  outline: 2px solid #2563eb;
  outline-offset: 3px;
}
.edge-choice:has(input:disabled) { cursor: default; opacity: 0.6; }
.edge-preview { width: 130px; height: 40px; object-fit: contain; background: #9ca3af; }
</style>
