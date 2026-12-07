<script setup lang="ts">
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
  if (await save()) emit('next')
}

defineExpose({ validateBeforeLeave: save })
onMounted(() => calc.setActivePage('page2_lamel_concave_side'))
</script>

<template>
  <div class="space-y-5">
    <div class="flex items-center justify-between gap-4 border-b pb-3">
      <B24Button label="Назад" color="air-secondary" :disabled="saving" @click="emit('back')" />
      <h2 class="flex-1 text-center text-3xl font-bold">Установка ламелей</h2>
      <B24Button label="Далее" color="air-secondary" :disabled="saving" @click="next" />
    </div>

    <div class="mx-auto w-full max-w-[600px]">
      <h3 id="lamel-concave-side" class="mb-3 text-center text-xl font-semibold">Куда направить вогнутую сторону ламели?</h3>
      <div role="group" aria-labelledby="lamel-concave-side" class="grid grid-cols-2 gap-3 p-1">
        <button
          v-for="option in options"
          :key="option.code"
          type="button"
          class="mounting-option"
          :aria-pressed="selected === option.code"
          :disabled="saving"
          @click="selected = option.code"
        >{{ option.label }}</button>
      </div>
      <p v-if="error" role="alert" class="mt-3 text-center text-red-700">{{ error }}</p>
    </div>
  </div>
</template>

<style scoped>
.mounting-option {
  cursor: pointer;
  border: 2px solid #e5e7eb;
  border-radius: 12px;
  background: white;
  padding: 12px;
  font-size: 14px;
  font-weight: 600;
  text-align: center;
}
.mounting-option:hover:not(:disabled) { border-color: #93c5fd; }
.mounting-option[aria-pressed="true"] {
  border-color: #3b82f6;
  box-shadow: 0 0 0 3px rgb(59 130 246 / 15%);
  background: #eff6ff;
}
.mounting-option:focus-visible { outline: 2px solid #2563eb; outline-offset: 3px; }
.mounting-option:disabled { cursor: not-allowed; opacity: .6; }
</style>
