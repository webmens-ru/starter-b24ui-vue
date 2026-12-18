<script setup lang="ts">
import { useWicketDrawingPreview } from '../drawing/wicketDrawingPreview'
import '../shared/wicketOptionButton.css'
import { useWicketStepDraft } from '../wicketStepDraft'
import { onMounted, ref } from 'vue'
import { saveWicketData } from '../../../app/api/wicket'
import { useCalculation } from '../../../composables/useCalculation'

const emit = defineEmits<{ next: []; back: [] }>()
const calc = useCalculation()
const options = [
  { code: 'street', label: 'На улицу' },
  { code: 'yard', label: 'Во двор' },
] as const
const selected = ref(calc.lamelConcaveSide.value)
useWicketDrawingPreview(() => ({ lamelConcaveSide: selected.value }))

const draft = useWicketStepDraft({ orderId: calc.orderId.value || calc.number.value || 0, productRowId: calc.productRowId.value, modelId: calc.modelId.value }, 'page2_lamel_concave_side', { selected })
const saving = ref(false)
const error = ref('')

async function save(): Promise<boolean> {
  if (saving.value) return false
  const side = selected.value
  saving.value = true
  error.value = ''
  try {
    const context = calc.getBaseSavePayload()
    await saveWicketData({ ...context, lamelConcaveSide: side })
    const current = calc.getBaseSavePayload()
    if (context.orderId !== current.orderId || context.productRowId !== current.productRowId || context.modelId !== current.modelId) return false
    calc.lamelConcaveSide.value = side
    return true
  } catch {
    error.value = 'Не удалось сохранить сторону установки. Нажмите «Далее», чтобы повторить.'
    return false
  } finally {
    saving.value = false
  }
}

async function next() {
  const values = draft.snapshot()
  if (!await save()) return
  draft.confirmed(values)
  emit('next')
}

defineExpose({ validateBeforeLeave: (direction?: 'back' | 'forward') => !saving.value && (direction === 'back' || !draft.hasChanges()) })
onMounted(() => {
  calc.setActivePage('page2_lamel_concave_side')
  draft.restore()
})
</script>

<template>
  <div class="space-y-5">
    <div class="flex items-center justify-between gap-4 border-b border-gray-200 pb-3">
      <B24Button label="Назад" color="air-secondary" :disabled="saving" @click="emit('back')" />
      <h2 class="flex-1 text-center text-3xl font-bold">Установка ламелей</h2>
      <B24Button label="Далее" color="air-secondary" :disabled="saving" @click="next" />
    </div>

    <div class="w-full">
      <h3 id="lamel-concave-side" class="mb-3 text-center text-xl font-semibold wicket-field-heading">Куда направить вогнутую сторону ламели?</h3>
      <div role="group" aria-labelledby="lamel-concave-side" class="grid grid-cols-2 gap-3 p-1 wicket-choice-group">
        <button
          v-for="option in options"
          :key="option.code"
          type="button"
          class="wicket-option-button"
          :aria-pressed="selected === option.code"
          :disabled="saving"
          @click="selected = option.code"
        >{{ option.label }}</button>
      </div>
      <p v-if="error" role="alert" class="mt-3 text-center text-red-700">{{ error }}</p>
    </div>
  </div>
</template>
