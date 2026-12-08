<script setup lang="ts">
import './shared/catalogTable.css'
import { formatMaterialPrice } from './shared/materialPrice'
import { computed, onMounted, reactive, ref } from 'vue'
import { participantRoleLabel } from '../../app/participantRoles'
import { useCalculation } from '../../composables/useCalculation'
import { getAdditionalPens, saveWicketData, recalculate } from '../../app/api/wicket'
import ImageViewer from './ImageViewer.vue'
import { createStepLeaveAttempt } from './stepLeaveAttempt'

interface PenItem {
  materialItemId: number
  marking: string
  mountingType?: 'welding' | 'threaded'
  price?: number | null
  canUseFrameColor: boolean
  colors: { id: number; name: string; label?: string }[]
  imageUrls?: string[]
}
const emit = defineEmits<{ (e: 'next'): void; (e: 'back'): void }>()
const calc = useCalculation()
const penItems = ref<PenItem[]>([])
const showPrices = computed(() => penItems.value.some(pen => pen.price !== undefined))
const loading = ref(true)
const loadFailed = ref(false)
const error = ref('')
const configured = calc.additionalPenSidesConfigured.value === 1
const legacyPending = !configured && (calc.additionalPenId.value != null || calc.additionalPenMaterialItemId.value != null || calc.isTherePen.value === 1 || calc.isTherePen.value === null)
const sides = reactive([
  { code: 'street', label: 'Ручка с улицы', id: configured ? calc.additionalPenStreetMaterialItemId.value : null, colorId: configured ? calc.additionalPenStreetColorId.value : null, touched: false, needsMapping: configured && calc.additionalPenStreetId.value != null && calc.additionalPenStreetMaterialItemId.value == null },
  { code: 'yard', label: 'Ручка со двора', id: configured ? calc.additionalPenYardMaterialItemId.value : null, colorId: configured ? calc.additionalPenYardColorId.value : null, touched: false, needsMapping: configured && calc.additionalPenYardId.value != null && calc.additionalPenYardMaterialItemId.value == null },
])
const sidePens = computed(() => sides.map(side => penItems.value.find(pen => pen.materialItemId === side.id)))
const fixedColors = computed(() => sidePens.value.map(soleCatalogColor))
const hasPens = computed(() => sides.some(side => side.id != null))
const legacyDescription = computed(() => {
  const pen = penItems.value.find(item => item.materialItemId === calc.additionalPenMaterialItemId.value)
  const color = pen?.colors.find(item => item.id === calc.penColorId.value)?.name
    ?? (calc.penColorId.value == null && pen?.canUseFrameColor ? 'Цвет каркаса' : calc.additionalPenColor.value || calc.penColor.value)
  return [pen?.marking ?? calc.additionalPenMarking.value, color].filter(Boolean).join(', ')
})
const legacyResolved = computed(() => !legacyPending || hasPens.value || sides.every(side => side.touched))

function validationError(): string {
  if (loading.value || loadFailed.value) return 'Не удалось загрузить справочник ручек'
  if (!legacyResolved.value) return 'Выберите сторону для ранее выбранной ручки или укажите «Не требуется» с обеих сторон'
  for (const side of sides) {
    if (side.needsMapping && !side.touched) return 'Выберите доступную модель ручки заново или укажите «Не требуется»'
    if (side.id == null) continue
    const pen = penItems.value.find(item => item.materialItemId === side.id)
    if (!pen) return 'Выберите доступную модель ручки'
    if (pen.mountingType !== 'threaded') continue
    if (side.colorId == null && !pen.canUseFrameColor) return `Выберите цвет: ${side.label.toLowerCase()}`
    if (side.colorId != null && !pen.colors.some(color => color.id === side.colorId)) return 'Цвет недоступен для выбранной ручки'
  }
  return ''
}
function syncFields() {
  calc.additionalPenSidesConfigured.value = 1
  calc.isTherePen.value = hasPens.value ? 1 : 0
  calc.isTherePenName.value = hasPens.value ? 'Будет' : 'Не будет'
  calc.penProvided.value = hasPens.value ? 'manufacturer' : ''
  calc.penInstalled.value = hasPens.value ? 'manufacturer' : ''
  calc.additionalPenId.value = null
  calc.additionalPenMaterialItemId.value = null
  calc.additionalPenStreetId.value = null
  calc.additionalPenYardId.value = null
  calc.penColorId.value = null
  calc.additionalPenColor.value = ''
  calc.additionalPenMarking.value = ''
  calc.penColor.value = ''
  const params = []
  for (const side of sides) {
    const pen = penItems.value.find(item => item.materialItemId === side.id)
    const colorId = pen?.mountingType === 'threaded' ? side.colorId : null
    const color = pen?.colors.find(item => item.id === colorId)
    const colorName = !pen ? '' : (color?.name ?? 'Цвет каркаса')
    if (side.code === 'street') {
      calc.additionalPenStreetMaterialItemId.value = side.id
      calc.additionalPenStreetColorId.value = colorId
      calc.additionalPenStreetMarking.value = pen?.marking ?? ''
      calc.additionalPenStreetColorName.value = colorName
    } else {
      calc.additionalPenYardMaterialItemId.value = side.id
      calc.additionalPenYardColorId.value = colorId
      calc.additionalPenYardMarking.value = pen?.marking ?? ''
      calc.additionalPenYardColorName.value = colorName
    }
    params.push({ paramCode: `${side.code}PenModel`, name: side.label, value: pen?.marking ?? 'Не требуется' })
    if (pen) params.push({ paramCode: `${side.code}PenColor`, name: `Цвет: ${side.label}`, value: colorName })
  }
  if (hasPens.value) {
    params.push({ paramCode: 'penProvider', name: 'Ручку предоставляет', value: participantRoleLabel('provide', 'manufacturer') })
    params.push({ paramCode: 'penInstaller', name: 'Ручку устанавливает', value: participantRoleLabel('install', 'manufacturer') })
  }
  calc.updateOrCreateBlock('additionalPen', params, 'Дополнительные ручки')
}
function captureRef<T>(target: { value: T }): () => void {
  const value = target.value
  return () => { target.value = value }
}
function capturePersistedSelection(): () => void {
  const restoreFields = [
    captureRef(calc.additionalPenMaterialItemId),
    captureRef(calc.additionalPenStreetMaterialItemId),
    captureRef(calc.additionalPenYardMaterialItemId),
    captureRef(calc.additionalPenSidesConfigured),
    captureRef(calc.additionalPenStreetId),
    captureRef(calc.additionalPenStreetColorId),
    captureRef(calc.additionalPenYardId),
    captureRef(calc.additionalPenYardColorId),
    captureRef(calc.additionalPenStreetMarking),
    captureRef(calc.additionalPenYardMarking),
    captureRef(calc.additionalPenStreetColorName),
    captureRef(calc.additionalPenYardColorName),
    captureRef(calc.isTherePen),
    captureRef(calc.isTherePenName),
    captureRef(calc.penProvided),
    captureRef(calc.penInstalled),
    captureRef(calc.additionalPenId),
    captureRef(calc.penColorId),
    captureRef(calc.additionalPenColor),
    captureRef(calc.additionalPenMarking),
    captureRef(calc.penColor),
  ]
  const index = calc.data.value.findIndex(block => block.blockCode === 'additionalPen')
  const previous = calc.data.value[index]
  const previousBlock = previous ? { ...previous, params: previous.params.map(param => ({ ...param })) } : undefined
  return () => {
    restoreFields.forEach(restore => restore())
    const currentIndex = calc.data.value.findIndex(block => block.blockCode === 'additionalPen')
    if (currentIndex !== -1) calc.data.value.splice(currentIndex, 1)
    if (previousBlock) calc.data.value.splice(Math.min(index, calc.data.value.length), 0, previousBlock)
  }
}
let revision = 0
let saveQueue: Promise<boolean> = Promise.resolve(true)
// Each queued operation reads the entire latest selection after the preceding request finishes.
function save(): Promise<boolean> {
  const operation = saveQueue.then(async () => {
    const invalid = validationError()
    if (invalid) { error.value = invalid; return false }
    const restorePersistedSelection = capturePersistedSelection()
    let persisted = false
    syncFields()
    try {
      await saveWicketData({ ...calc.getBaseSavePayload(),
        additionalPenSidesConfigured: 1,
        additionalPenStreetMaterialItemId: calc.additionalPenStreetMaterialItemId.value,
        additionalPenStreetColorId: calc.additionalPenStreetColorId.value,
        additionalPenYardMaterialItemId: calc.additionalPenYardMaterialItemId.value,
        additionalPenYardColorId: calc.additionalPenYardColorId.value,
        isTherePen: calc.isTherePen.value,
        penProvided: calc.penProvided.value || null,
        penInstalled: calc.penInstalled.value || null,
        additionalPenMaterialItemId: null, penColorId: null })
      persisted = true
      if (calc.priceRetail.value) {
        const result = await recalculate({ orderId: Number(calc.number.value), productRowId: calc.getCurrentProductRowContext().productRowId, productType: calc.productType.value, model: calc.model.value, modelId: calc.modelId.value })
        calc.updatePriceBlock(result.priceDealer, result.priceRetail)
      }
      error.value = ''
      return true
    } catch {
      if (!persisted) restorePersistedSelection()
      error.value = persisted
        ? 'Ручки сохранены, но не удалось обновить цену. Повторите попытку.'
        : 'Не удалось сохранить ручки. Повторите попытку.'
      return false
    }
  })
  saveQueue = operation
  return operation
}
function changed() {
  revision++
  error.value = ''
  if (!validationError()) void save()
}
function soleCatalogColor(pen?: PenItem) {
  return pen?.mountingType === 'threaded' && !pen.canUseFrameColor && pen.colors.length === 1
    ? pen.colors[0]
    : undefined
}

function selectPen(index: number, id: number | null) {
  const side = sides[index]!
  side.touched = true
  if (side.id !== id) {
    side.id = id
    side.colorId = soleCatalogColor(sidePens.value[index])?.id ?? null
  }
  changed()
}
function selectPenFromCheckbox(index: number, id: number | null, event: Event): void {
  const checkbox = event.currentTarget as HTMLInputElement
  if (checkbox.checked) {
    selectPen(index, id)
  } else {
    checkbox.checked = true
  }
}
function selectColor(index: number, event: Event) {
  const value = (event.target as HTMLSelectElement).value
  sides[index]!.colorId = value === '' ? null : Number(value)
  changed()
}
async function validateAndSave(): Promise<boolean> {
  error.value = validationError()
  if (error.value) return false
  let currentRevision: number
  do {
    currentRevision = revision
    if (!await save()) return false
    // Edits made during a request must also finish before navigation.
  } while (currentRevision !== revision)
  return true
}
const { validateBeforeLeave, next: continueToNext } = createStepLeaveAttempt(validateAndSave, () => emit('next'))
defineExpose({ validateBeforeLeave })
onMounted(async () => {
  calc.setActivePage('page10')
  try {
    penItems.value = (await getAdditionalPens(calc.modelId.value)).items
    sides.forEach((side, index) => {
      const pen = sidePens.value[index]
      const color = fixedColors.value[index]
      if (color) side.colorId = color.id
      else if (pen?.mountingType === 'threaded' && pen.canUseFrameColor && !pen.colors.length) side.colorId = null
    })
  } catch { loadFailed.value = true } finally { loading.value = false }
})
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="sticky-header-fill sticky top-0 z-10 pb-2 bg-gray-50 border-b border-gray-200 flex items-center justify-between flex-wrap gap-2">
      <B24Button label="Назад" color="air-secondary" @click="emit('back')" />
      <span class="text-2xl font-bold flex-1 text-center">Дополнительные ручки</span>
      <B24Button label="Далее" color="air-secondary" @click="continueToNext" />
    </div>
    <p v-if="legacyPending && !legacyResolved" role="status">Ранее выбрана одна ручка без указания стороны: {{ legacyDescription }}. Выберите сторону или укажите «Не требуется» с обеих сторон.</p>
    <p v-if="error" class="text-sm text-red-600" role="alert">{{ error }}</p>
    <p v-if="loading">Загрузка...</p>
    <p v-else-if="loadFailed" role="alert">Не удалось загрузить справочник ручек. Повторите открытие шага.</p>
    <template v-else>
      <section v-for="(side, index) in sides" :key="side.code" class="flex flex-col gap-3">
        <h2 class="text-lg font-semibold">{{ side.label }}</h2>
        <div class="catalog-table-container pen-table-scroll" tabindex="0" role="region" :aria-label="side.label">
          <table class="catalog-table pen-table">
            <thead>
              <tr>
                <th scope="col" class="catalog-table-choice">Выбрать</th>
                <th scope="col" class="pen-photo">Фото</th>
                <th scope="col">Ручка</th>
                <th v-if="showPrices" scope="col" class="pen-price text-right">Цена</th>
              </tr>
            </thead>
            <tbody>
              <tr :class="{ selected: side.id == null && (!legacyPending || side.touched) && (!side.needsMapping || side.touched) }">
                <td class="catalog-table-choice">
                  <input :name="`${side.code}-pen`" type="checkbox" value="none" aria-label="Не требуется"
                    :checked="side.id == null && (!legacyPending || side.touched) && (!side.needsMapping || side.touched)"
                    @change="selectPenFromCheckbox(index, null, $event)" />
                </td>
                <td>—</td>
                <td>Не требуется</td>
                <td v-if="showPrices" class="text-right">—</td>
              </tr>
              <template v-for="pen in penItems" :key="pen.materialItemId">
                <tr class="catalog-table-hoverable"
                  :class="{ selected: side.id === pen.materialItemId }">
                  <td class="catalog-table-choice">
                    <input :name="`${side.code}-pen`" type="checkbox" :value="pen.materialItemId" :aria-label="pen.marking"
                      :checked="side.id === pen.materialItemId" @change="selectPenFromCheckbox(index, pen.materialItemId, $event)" />
                  </td>
                  <td>
                    <ImageViewer v-if="pen.imageUrls?.length" :title="pen.marking" :images="pen.imageUrls" enlarge compact />
                    <span v-else aria-label="Фото нет">—</span>
                  </td>
                  <td><span class="line-clamp-2 font-semibold" :title="pen.marking">{{ pen.marking }}</span></td>
                  <td v-if="showPrices" class="text-right whitespace-nowrap" :data-pen-price="`${side.code}-${pen.materialItemId}`">
                    {{ formatMaterialPrice(pen.price) }}
                  </td>
                </tr>
                <tr v-if="side.id === pen.materialItemId" class="bg-gray-50">
                  <td :colspan="showPrices ? 4 : 3" class="pen-color-cell">
                    <p v-if="fixedColors[index]" class="text-sm text-gray-600">
                      Цвет ручки: {{ fixedColors[index]?.label ?? fixedColors[index]?.name }}
                    </p>
                    <label v-else-if="pen.mountingType === 'threaded'
                      && (pen.colors.length ?? 0) > (pen.canUseFrameColor ? 0 : 1)" class="flex flex-col gap-2">
                      <span class="font-semibold">Цвет ручки</span>
                      <select :name="`${side.code}-pen-color`" :value="side.colorId ?? ''"
                        :required="!pen.canUseFrameColor" class="w-full rounded border border-gray-300 bg-white p-2"
                        @change="selectColor(index, $event)">
                        <option value="" :disabled="!pen.canUseFrameColor">
                          {{ pen.canUseFrameColor ? 'Цвет каркаса' : 'Выберите цвет' }}
                        </option>
                        <option v-for="color in pen.colors" :key="color.id" :value="color.id">
                          {{ color.label ?? color.name }}
                        </option>
                      </select>
                    </label>
                    <p v-else-if="pen.mountingType === 'threaded' && !pen.canUseFrameColor"
                      class="text-sm text-gray-600">Для ручки нет доступных цветов</p>
                    <p v-else class="text-sm text-gray-600">Окрашивается в цвет каркаса</p>
                  </td>
                </tr>
              </template>
            </tbody>
          </table>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.pen-table-scroll {
  --pen-row-height: 88px;
  --pen-header-height: 44px;
  max-height: calc(var(--pen-header-height) + 5 * var(--pen-row-height) + 2px);
  overflow: auto;
}
.pen-table { min-width: 360px; table-layout: fixed; }
.pen-table thead { position: sticky; top: 0; z-index: 1; }
.pen-table th { height: var(--pen-header-height); padding: 6px 12px; }
.pen-table td { height: var(--pen-row-height); padding: 6px 12px; }
.pen-table .pen-color-cell { height: auto; padding: 8px 12px; }
.pen-photo { width: 100px; }
.pen-price { width: 120px; }
</style>
