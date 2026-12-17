<script setup lang="ts">
import { computed, ref, watch, onMounted, onBeforeUnmount } from 'vue'
import { OPENING_LABELS } from '../../app/openingLabels'
import { useCalculation } from '../../composables/useCalculation'
import { saveWicketData, recalculate } from '../../app/api/wicket'
import * as yup from 'yup'
import { createStepLeaveAttempt } from './stepLeaveAttempt'
import { clearedGeometryLaying, acknowledgeGeometryLayingReset, canonicalGeometryNumber } from './geometryFillingReset'

const emit = defineEmits<{
  (e: 'next'): void
  (e: 'back'): void
}>()

const calc = useCalculation()
const context = calc.getCurrentProductRowContext()
let disposed = false
let initialized = false
let editVersion = 0
const saving = ref(false)
const saveError = ref('')
const isCurrent = () => !disposed && calc.orderId.value === context.orderId && calc.productRowId.value === context.productRowId && String(calc.modelId.value) === String(context.modelId)
onBeforeUnmount(() => { disposed = true; if (debounceTimer) clearTimeout(debounceTimer) })

// ─── Поля формы ──────────────────────────────────────────────────────────────
const width      = ref<string>('')
const height     = ref<string>('')
const clearance  = ref<string>('')
const sostoyaniye = ref<string>('Готов')
const note = ref('')

const geometry = () => JSON.stringify([width.value, height.value, clearance.value].map(canonicalGeometryNumber))
let savedGeometry = JSON.stringify([calc.widthProyema.value, calc.heightProyema.value, calc.clearanceProyema.value].map(canonicalGeometryNumber))
watch([width, height, clearance, sostoyaniye, note], () => {
  if (!initialized || !isCurrent()) return
  ++editVersion
  if (geometry() !== savedGeometry) calc.markFillingForRecalculation()
}, { flush: 'sync' })

// ─── Ошибки ──────────────────────────────────────────────────────────────────
const errWidth     = ref('')
const errHeight    = ref('')
const errClearance = ref('')

// ─── Yup схема ───────────────────────────────────────────────────────────────
const schema = yup.object({
  width:     yup.number().typeError('Только числа').required('Обязательное поле').min(700,  'От 700 до 1200 мм').max(1200, 'От 700 до 1200 мм'),
  height:    yup.number().typeError('Только числа').required('Обязательное поле').min(1500, 'От 1500 до 2500 мм').max(2500, 'От 1500 до 2500 мм'),
  clearance: yup.number().typeError('Только числа').required('Обязательное поле').min(10,   'От 10 до 100 мм').max(100,  'От 10 до 100 мм'),
})

type FieldName = 'width' | 'height' | 'clearance'
const errRefs: Record<FieldName, typeof errWidth> = { width: errWidth, height: errHeight, clearance: errClearance }

async function validateField(field: FieldName, raw: string | number) {
  const str = String(raw ?? '').trim()
  const val = str === '' ? undefined : Number(str)
  try {
    await schema.validateAt(field, { [field]: val })
    errRefs[field].value = ''
  } catch (e) {
    if (!(e instanceof yup.ValidationError)) throw e
    errRefs[field].value = e.message
  }
}

function openingValues() {
  const rawW = String(width.value ?? '').trim()
  const rawH = String(height.value ?? '').trim()
  const rawC = String(clearance.value ?? '').trim()
  return {
    width:     rawW === '' ? undefined : Number(rawW),
    height:    rawH === '' ? undefined : Number(rawH),
    clearance: rawC === '' ? undefined : Number(rawC),
  }
}

const stepValid = computed(() => schema.isValidSync(openingValues()))

async function validateAll(): Promise<boolean> {
  try {
    await schema.validate(openingValues(), { abortEarly: false })
    errWidth.value = errHeight.value = errClearance.value = ''
    return true
  } catch (e) {
    if (!(e instanceof yup.ValidationError)) throw e
    errWidth.value = errHeight.value = errClearance.value = ''
    for (const err of e.inner) {
      if (err.path && err.path in errRefs) errRefs[err.path as FieldName].value = err.message
    }
    return false
  }
}

// ─── Debounce ────────────────────────────────────────────────────────────────
let debounceTimer: ReturnType<typeof setTimeout> | null = null

function debouncedSave() {
  if (debounceTimer) clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => { if (stepValid.value) void save() }, 1000)
}

// ─── Синхронизация + сохранение ──────────────────────────────────────────────
function syncCalcFields() {
  calc.widthProyema.value      = width.value
  calc.heightProyema.value     = height.value
  calc.clearanceProyema.value  = clearance.value
  calc.sostoyaniyeProyema.value = sostoyaniye.value
  calc.openingNote.value = note.value.trim()
}

function buildBlock() {
  calc.updateOrCreateBlock('opening', [
    { paramCode: 'width', name: 'Ширина',            value: calc.widthProyema.value },
    { paramCode: 'height', name: 'Высота',            value: calc.heightProyema.value },
    { paramCode: 'clearance', name: 'Просвет',           value: calc.clearanceProyema.value },
    { paramCode: 'openingCondition', name: 'Состояние проема',  value: calc.sostoyaniyeProyema.value },
    ...(calc.openingNote.value ? [{ paramCode: 'openingNote', name: 'Примечание', value: calc.openingNote.value }] : []),
  ], 'Проем')
}

async function save(): Promise<boolean> {
  if (saving.value || !isCurrent()) return false
  const version = editVersion
  const requestGeometry = geometry()
  const clearLaying = String(calc.modelId.value) === '3' && requestGeometry !== savedGeometry
  if (clearLaying) calc.markFillingForRecalculation()
  saving.value = true
  saveError.value = ''
  syncCalcFields()
  buildBlock()

  try {
    await saveWicketData({
      ...calc.getBaseSavePayload(),
      widthProyema:       calc.widthProyema.value,
      heightProyema:      calc.heightProyema.value,
      clearanceProyema:   calc.clearanceProyema.value,
      sostoyaniyeProyema: calc.sostoyaniyeProyema.value,
      openingNote: calc.openingNote.value || null,
      ...(clearLaying ? clearedGeometryLaying : {}),
    })
  } catch (e) {
    console.warn('saveWicketData:', e)
    if (isCurrent()) saveError.value = 'Не удалось сохранить данные проёма. Повторите попытку.'
    return false
  } finally {
    saving.value = false
  }
  if (!isCurrent() || version !== editVersion) return false
  savedGeometry = requestGeometry
  if (clearLaying) acknowledgeGeometryLayingReset(calc)

  // Для модели 3 (штакетник) пересчёт не выполняется
  if (String(calc.modelId.value) !== '3' && calc.priceRetail.value) {
    try {
      const result = await recalculate({
        orderId: Number(calc.number.value),
        productRowId: calc.getCurrentProductRowContext().productRowId,
        productType:       calc.productType.value,
        model:              calc.model.value,
        modelId:           calc.modelId.value,
      })
      if (isCurrent() && version === editVersion) calc.updatePriceBlock(result.priceDealer, result.priceRetail)
    } catch (e) {
      console.warn('recalculate:', e)
    }
  }
  return isCurrent() && version === editVersion
}

async function validateAndSave(): Promise<boolean> {
  if (!(await validateAll())) return false
  if (debounceTimer) {
    clearTimeout(debounceTimer)
    debounceTimer = null
  }
  return await save()
}

const leaveAttempt = createStepLeaveAttempt(validateAndSave, () => emit('next'))
const { validateBeforeLeave, next: handleNext } = leaveAttempt

defineExpose({ validateBeforeLeave })

// ─── Монтирование ────────────────────────────────────────────────────────────
onMounted(async () => {
  calc.setActivePage('page7')

  const w = calc.widthProyema.value
  const h = calc.heightProyema.value
  const c = calc.clearanceProyema.value
  const s = calc.sostoyaniyeProyema.value
  if (w != null && w !== '') width.value = String(w)
  if (h != null && h !== '') height.value = String(h)
  if (c != null && c !== '') clearance.value = String(c)
  if (s) sostoyaniye.value = String(s)

  note.value = calc.openingNote.value
  initialized = true
  await save()
})
</script>

<template>
  <div class="flex flex-col gap-4">

    <!-- Заголовок + кнопки -->
    <div class="sticky-header-fill sticky top-0 z-10 pb-2 bg-gray-50 border-b border-gray-200 flex items-center justify-between flex-wrap gap-2">
      <B24Button label="Назад" color="air-secondary" @click="emit('back')" />
      <span class="text-2xl font-bold flex-1 text-center">Проём</span>
      <B24Button label="Далее" :disabled="saving || !stepValid" color="air-secondary" @click="handleNext" />
    </div>

    <p v-if="saveError" role="alert">{{ saveError }}</p>
    <div class="flex flex-col gap-5" style="padding-inline: 4px;">

      <!-- Готовность проема -->
      <div class="flex flex-col gap-3 items-center w-full text-center">
        <span class="text-lg font-semibold">{{ OPENING_LABELS.openingCondition }}</span>
        <div class="option-grid wicket-choice-group">
          <label class="lock-card">
            <input
              v-model="sostoyaniye"
              type="radio"
              value="Готов"
              class="sr-only"
              @change="save"
            />
            <div class="card-content">
              <span class="block font-semibold text-center">Готов</span>
            </div>
          </label>
          <label class="lock-card">
            <input
              v-model="sostoyaniye"
              type="radio"
              value="Не готов"
              class="sr-only"
              @change="save"
            />
            <div class="card-content">
              <span class="block font-semibold text-center">На стадии строительства</span>
            </div>
          </label>
        </div>
      </div>

      <!-- Размеры -->
      <div class="flex flex-col gap-4">
        <!-- Ширина -->
        <div class="flex flex-col gap-1">
          <label class="font-semibold text-sm" for="width">{{ OPENING_LABELS.width }}</label>
          <input
            id="width"
            v-model="width"
            :aria-invalid="!!errWidth || !String(width ?? '').trim()"
            type="text"
            placeholder="Введите ширину (700–1200)"
            class="w-full border rounded bg-white px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-blue-400"
            :class="errWidth ? 'border-red-500' : 'border-gray-300'"
            @blur="validateField('width', width)"
            @input="validateField('width', width); debouncedSave()"
          />
          <span v-if="errWidth" class="text-xs text-red-500">{{ errWidth }}</span>
        </div>

        <!-- Высота -->
        <div class="flex flex-col gap-1">
          <label class="font-semibold text-sm" for="height">{{ OPENING_LABELS.height }}</label>
          <input
            id="height"
            v-model="height"
            :aria-invalid="!!errHeight || !String(height ?? '').trim()"
            type="text"
            placeholder="Введите высоту (1500–2500)"
            class="w-full border rounded bg-white px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-blue-400"
            :class="errHeight ? 'border-red-500' : 'border-gray-300'"
            @blur="validateField('height', height)"
            @input="validateField('height', height); debouncedSave()"
          />
          <span v-if="errHeight" class="text-xs text-red-500">{{ errHeight }}</span>
        </div>

        <!-- Просвет -->
        <div class="flex flex-col gap-1">
          <label class="font-semibold text-sm" for="clearance">{{ OPENING_LABELS.clearance }}</label>
          <input
            id="clearance"
            v-model="clearance"
            :aria-invalid="!!errClearance || !String(clearance ?? '').trim()"
            type="text"
            placeholder="Введите просвет (10–100)"
            class="w-full border rounded bg-white px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-blue-400"
            :class="errClearance ? 'border-red-500' : 'border-gray-300'"
            @blur="validateField('clearance', clearance)"
            @input="validateField('clearance', clearance); debouncedSave()"
          />
          <span v-if="errClearance" class="text-xs text-red-500">{{ errClearance }}</span>
        </div>
        <div class="flex flex-col gap-1">
          <label class="font-semibold text-sm" for="opening-note">Примечание</label>
          <textarea id="opening-note" v-model="note" rows="3" maxlength="1000"
            placeholder="Укажите особенности проёма, например уклон или неровности"
            class="w-full resize-y rounded border border-gray-300 bg-white px-3 py-2"
            @input="debouncedSave" />
        </div>
      </div>

    </div>
  </div>
</template>

<style scoped>
.option-grid {
  width: 100%;
  max-width: 308px;
  display: grid;
  grid-template-columns: 1fr;
  gap: 12px;
  padding: 4px;
}

@media (min-width: 640px) {
  .option-grid {
    grid-template-columns: repeat(2, 1fr);
    max-width: 620px;
  }
}

.lock-card {
  min-width: 0;
  font-size: 14px;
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
</style>
