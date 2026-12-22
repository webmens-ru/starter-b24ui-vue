<script setup lang="ts">
import { useWicketDrawingPreview } from './drawing/wicketDrawingPreview'
import { computed, ref, watch, onMounted, onBeforeUnmount } from 'vue'
import { millimeterInputValue, unchangedMillimeters } from '../../app/millimeterPresentation'
import { OPENING_LABELS } from '../../app/openingLabels'
import { useCalculation } from '../../composables/useCalculation'
import { saveWicketData, recalculate } from '../../app/api/wicket'
import * as yup from 'yup'
import { useWicketStepDraft } from './wicketStepDraft'
import { createStepLeaveAttempt } from './stepLeaveAttempt'
import { clearedGeometryLaying, acknowledgeGeometryLayingReset, canonicalGeometryNumber } from './geometryFillingReset'

const emit = defineEmits<{
  (e: 'next'): void
  (e: 'back'): void
}>()

const calc = useCalculation()
const context = calc.getCurrentProductRowContext()
let disposed = false
const initialized = ref(false)
let editVersion = 0
const saving = ref(false)
const saveError = ref('')
const isCurrent = () => !disposed && calc.orderId.value === context.orderId && calc.productRowId.value === context.productRowId && String(calc.modelId.value) === String(context.modelId)
onBeforeUnmount(() => { disposed = true })

// ─── Поля формы ──────────────────────────────────────────────────────────────
const width      = ref<string>('')
const height     = ref<string>('')
const clearance  = ref<string>('')
const sostoyaniye = ref<string>('Готов')
const note = ref('')
const draft = useWicketStepDraft(context, 'page7', { width, height, clearance, sostoyaniye, note })

const geometry = () => JSON.stringify([width.value, height.value, clearance.value].map(canonicalGeometryNumber))
let savedGeometry = JSON.stringify([calc.widthProyema.value, calc.heightProyema.value, calc.clearanceProyema.value].map(canonicalGeometryNumber))
watch([width, height, clearance, sostoyaniye, note], () => {
  if (!initialized.value || !isCurrent()) return
  ++editVersion
}, { flush: 'sync' })

// ─── Ошибки ──────────────────────────────────────────────────────────────────
const errWidth     = ref('')
const errHeight    = ref('')
const errClearance = ref('')

// ─── Yup схема ───────────────────────────────────────────────────────────────
type FieldName = 'width' | 'height' | 'clearance'
const savedDimensions = {
  width: calc.widthProyema,
  height: calc.heightProyema,
  clearance: calc.clearanceProyema,
}

function openingDimension(field: FieldName, min: number, max: number) {
  const range = `От ${min} до ${max} мм`
  return yup.number().typeError('Только числа').required('Обязательное поле')
    .min(min, range).max(max, range)
    .test('whole-millimeters', 'Введите целое число в миллиметрах', value =>
      Number.isInteger(value) || unchangedMillimeters(value, savedDimensions[field].value))
}

const schema = yup.object({
  width: openingDimension('width', 700, 1200),
  height: openingDimension('height', 1500, 2500),
  clearance: openingDimension('clearance', 10, 100),
})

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

useWicketDrawingPreview(() => initialized.value && stepValid.value ? {
  widthProyema: width.value,
  heightProyema: height.value,
  clearanceProyema: clearance.value,
} : {})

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

// ─── Синхронизация + сохранение ──────────────────────────────────────────────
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
  saving.value = true
  saveError.value = ''
  const opening = {
    widthProyema: width.value,
    heightProyema: height.value,
    clearanceProyema: clearance.value,
    sostoyaniyeProyema: sostoyaniye.value,
    openingNote: note.value.trim() || null,
  }

  try {
    await saveWicketData({
      ...calc.getBaseSavePayload(),
      ...opening,
      ...(clearLaying ? clearedGeometryLaying : {}),
    })
  } catch (e) {
    console.warn('saveWicketData:', e)
    if (isCurrent()) saveError.value = 'Не удалось сохранить данные проёма. Повторите попытку.'
    return false
  } finally {
    saving.value = false
  }
  if (!isCurrent()) return false
  calc.widthProyema.value = opening.widthProyema
  calc.heightProyema.value = opening.heightProyema
  calc.clearanceProyema.value = opening.clearanceProyema
  calc.sostoyaniyeProyema.value = opening.sostoyaniyeProyema
  calc.openingNote.value = opening.openingNote ?? ''
  buildBlock()
  savedGeometry = requestGeometry
  if (clearLaying) {
    calc.markFillingForRecalculation()
    acknowledgeGeometryLayingReset(calc)
  }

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
  const values = draft.snapshot()
  const saved = await save()
  if (saved) draft.confirmed(values)
  return saved
}

const leaveAttempt = createStepLeaveAttempt(validateAndSave, () => emit('next'))
const { validateBeforeLeave, next: handleNext } = leaveAttempt

defineExpose({ validateBeforeLeave: (direction?: 'back' | 'forward') => direction === 'back' || (direction === 'forward' ? !draft.hasChanges() : validateBeforeLeave()) })

// ─── Монтирование ────────────────────────────────────────────────────────────
onMounted(() => {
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
  draft.restore()
  initialized.value = true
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
        <span class="w-full text-left text-lg font-semibold wicket-field-heading">{{ OPENING_LABELS.openingCondition }}</span>
        <div class="wicket-choice-group">
          <label class="lock-card">
            <input
              v-model="sostoyaniye"
              type="radio"
              value="Готов"
              class="sr-only"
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
          <label class="font-semibold text-sm wicket-field-heading" for="width">{{ OPENING_LABELS.width }}</label>
          <input
            id="width"
            :value="millimeterInputValue(width, savedDimensions.width.value)"
            :aria-invalid="!!errWidth || !String(width ?? '').trim()"
            type="text"
            placeholder="Введите ширину (700–1200)"
            class="w-full border rounded bg-white px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-blue-400"
            :class="errWidth ? 'border-red-500' : 'border-gray-300'"
            @blur="validateField('width', width)"
            inputmode="numeric"
            @input="width = ($event.target as HTMLInputElement).value; validateField('width', width)"
          />
          <span v-if="errWidth" class="text-xs text-red-500">{{ errWidth }}</span>
        </div>

        <!-- Высота -->
        <div class="flex flex-col gap-1">
          <label class="font-semibold text-sm wicket-field-heading" for="height">{{ OPENING_LABELS.height }}</label>
          <input
            id="height"
            :value="millimeterInputValue(height, savedDimensions.height.value)"
            :aria-invalid="!!errHeight || !String(height ?? '').trim()"
            type="text"
            placeholder="Введите высоту (1500–2500)"
            class="w-full border rounded bg-white px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-blue-400"
            :class="errHeight ? 'border-red-500' : 'border-gray-300'"
            @blur="validateField('height', height)"
            inputmode="numeric"
            @input="height = ($event.target as HTMLInputElement).value; validateField('height', height)"
          />
          <span v-if="errHeight" class="text-xs text-red-500">{{ errHeight }}</span>
        </div>

        <!-- Просвет -->
        <div class="flex flex-col gap-1">
          <label class="font-semibold text-sm wicket-field-heading" for="clearance">{{ OPENING_LABELS.clearance }}</label>
          <input
            id="clearance"
            :value="millimeterInputValue(clearance, savedDimensions.clearance.value)"
            :aria-invalid="!!errClearance || !String(clearance ?? '').trim()"
            type="text"
            placeholder="Введите просвет (10–100)"
            class="w-full border rounded bg-white px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-blue-400"
            :class="errClearance ? 'border-red-500' : 'border-gray-300'"
            @blur="validateField('clearance', clearance)"
            inputmode="numeric"
            @input="clearance = ($event.target as HTMLInputElement).value; validateField('clearance', clearance)"
          />
          <span v-if="errClearance" class="text-xs text-red-500">{{ errClearance }}</span>
        </div>
        <div class="flex flex-col gap-1">
          <label class="font-semibold text-sm wicket-field-heading" for="opening-note">Примечание</label>
          <textarea id="opening-note" v-model="note" rows="3" maxlength="1000"
            placeholder="Укажите особенности проёма, например уклон или неровности"
            class="w-full resize-y rounded border border-gray-300 bg-white px-3 py-2"
          />
        </div>
      </div>

    </div>
  </div>
</template>

<style scoped>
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
