<script setup lang="ts">
import './shared/wicketOptionButton.css'
import './shared/catalogTable.css'
import { formatMaterialPrice } from './shared/materialPrice'
import MaterialFilterMenu from './shared/MaterialFilterMenu.vue'
import MaterialSortHeader from './shared/MaterialSortHeader.vue'
import ColorSelectMenu from './shared/ColorSelectMenu.vue'
import ColorSwatch from './shared/ColorSwatch.vue'
import { numericMaterialValue, useMaterialTableSort } from './shared/materialTableSort'
import { computed, onBeforeUnmount, onMounted, reactive, ref, toRef } from 'vue'
import { participantRoleLabel } from '../../app/participantRoles'
import { useCalculation } from '../../composables/useCalculation'
import { getAdditionalPens, saveWicketData, recalculate } from '../../app/api/wicket'
import ImageViewer from './ImageViewer.vue'
import { useWicketStepDraft } from './wicketStepDraft'
import { createStepLeaveAttempt } from './stepLeaveAttempt'
import { ADDITIONAL_PEN_MODES, additionalPenModeHasNote, appendAdditionalPenSideSummary, type AdditionalPenMode } from './additionalPenModes'

interface PenItem {
  materialItemId: number
  marking: string
  mountingType?: 'welding' | 'threaded'
  price?: number | null
  canUseFrameColor: boolean
  colors: { id: number; name: string; label?: string; hex?: string | null }[]
  imageUrls?: string[]
}
const props = defineProps<{ configuration?: boolean; catalogSide?: 'street' | 'yard' }>()
const emit = defineEmits<{ (e: 'next'): void; (e: 'back'): void }>()
const calc = useCalculation()
const penItems = ref<PenItem[]>([])
const sortColumns = [
  { code: 'marking', label: 'Наименование', value: (pen: PenItem) => pen.marking },
  { code: 'price', label: 'Цена', value: (pen: PenItem) => numericMaterialValue(pen.price) },
]
const catalogFilter = reactive<{ street: string[]; yard: string[] }>({ street: [], yard: [] })
const catalogFilterOptions = computed(() => penItems.value.map(pen => ({
  id: String(pen.materialItemId), name: pen.marking,
})))
function filterPens(side: keyof typeof catalogFilter): PenItem[] {
  const selectedIds = new Set(catalogFilter[side])
  return selectedIds.size ? penItems.value.filter(pen => selectedIds.has(String(pen.materialItemId))) : penItems.value
}
const catalogSort = {
  street: useMaterialTableSort(() => filterPens('street'), sortColumns),
  yard: useMaterialTableSort(() => filterPens('yard'), sortColumns),
}
const showPrices = computed(() => penItems.value.some(pen => pen.price !== undefined))
const loading = ref(!props.configuration)
const loadFailed = ref(false)
const error = ref('')
const configured = calc.additionalPenSidesConfigured.value === 1
const legacyPending = !configured && (calc.additionalPenId.value != null || calc.additionalPenMaterialItemId.value != null || calc.isTherePen.value === 1 || calc.isTherePen.value === null)
const sides = reactive([
  { code: 'street' as const, label: 'Ручка с улицы', id: configured ? calc.additionalPenStreetMaterialItemId.value : null, colorId: configured ? calc.additionalPenStreetColorId.value : null, mode: calc.additionalPenStreetMode.value, note: calc.additionalPenStreetNote.value, touched: false, needsMapping: configured && calc.additionalPenStreetId.value != null && calc.additionalPenStreetMaterialItemId.value == null },
  { code: 'yard' as const, label: 'Ручка со двора', id: configured ? calc.additionalPenYardMaterialItemId.value : null, colorId: configured ? calc.additionalPenYardColorId.value : null, mode: calc.additionalPenYardMode.value, note: calc.additionalPenYardNote.value, touched: false, needsMapping: configured && calc.additionalPenYardId.value != null && calc.additionalPenYardMaterialItemId.value == null },
])
if (props.configuration) {
  for (const side of sides) {
    side.mode ??= side.id != null || side.needsMapping ? 'standard' : 'none'
  }
}
function usesCatalog(side: typeof sides[number]): boolean {
  return side.mode === null || side.mode === 'standard'
}
function isCurrentCatalogSide(side: typeof sides[number]): boolean {
  return !props.catalogSide || side.code === props.catalogSide
}
const catalogTitle = computed(() => sides.find(side => side.code === props.catalogSide)?.label ?? 'Выбор дополнительных ручек')
const sidePens = computed(() => sides.map(side => penItems.value.find(pen => usesCatalog(side) && pen.materialItemId === side.id)))
const fixedColors = computed(() => sidePens.value.map(soleCatalogColor))
const hasPens = computed(() => sides.some(side => side.mode === null ? side.id != null : side.mode !== 'none'))
const incompleteCatalog = computed(() => sides.some(side => side.mode === 'standard' && side.id == null))
const provided = computed(() => {
  const hasManufacturer = sides.some(side => side.mode === 'standard' || side.mode === 'custom' || side.mode === null && side.id != null)
  return hasManufacturer ? 'manufacturer' : hasPens.value ? 'customer' : ''
})
const legacyDescription = computed(() => {
  const pen = penItems.value.find(item => item.materialItemId === calc.additionalPenMaterialItemId.value)
  const color = pen?.colors.find(item => item.id === calc.penColorId.value)?.name
    ?? (calc.penColorId.value == null && pen?.canUseFrameColor ? 'Цвет каркаса' : calc.additionalPenColor.value || calc.penColor.value)
  return [pen?.marking ?? calc.additionalPenMarking.value, color].filter(Boolean).join(', ')
})
const legacyResolved = computed(() => !legacyPending || hasPens.value || sides.every(side => side.touched))

function isNoteMissing(side: typeof sides[number]): boolean {
  return additionalPenModeHasNote(side.mode) && side.note.trim() === ''
}

const submitted = ref(false)

function catalogChoiceError(side: typeof sides[number]): string {
  if (side.mode === 'standard' && side.id == null) return 'Выберите стандартную ручку из каталога'
  if (side.needsMapping && !side.touched) return 'Выберите доступную модель ручки заново или укажите «Не требуется»'
  if (side.id != null && !penItems.value.some(item => item.materialItemId === side.id)) return 'Выберите доступную модель ручки'
  return ''
}

function catalogColorError(side: typeof sides[number], pen: typeof penItems.value[number]): string {
  if (pen.mountingType !== 'threaded') return ''
  if (side.colorId == null && !pen.canUseFrameColor) return `Выберите цвет: ${side.label.toLowerCase()}`
  if (side.colorId != null && !pen.colors.some(color => color.id === side.colorId)) return 'Цвет недоступен для выбранной ручки'
  return ''
}

function validationError(): string {
  const missingNote = sides.find(isNoteMissing)
  if (missingNote) return `Заполните примечание для ручки ${missingNote.code === 'street' ? 'с улицы' : 'со двора'}`
  if (!legacyResolved.value) return 'Выберите сторону для ранее выбранной ручки или укажите «Не требуется» с обеих сторон'
  if (props.configuration) return ''
  if (loading.value || loadFailed.value) return 'Не удалось загрузить справочник ручек'
  for (const side of sides) {
    if (!isCurrentCatalogSide(side) || !usesCatalog(side)) continue
    const choiceError = catalogChoiceError(side)
    if (choiceError) return choiceError
    const pen = penItems.value.find(item => item.materialItemId === side.id)
    const colorError = pen ? catalogColorError(side, pen) : ''
    if (colorError) return colorError
  }
  return ''
}
function syncFields() {
  calc.additionalPenSidesConfigured.value = 1
  calc.isTherePen.value = hasPens.value ? 1 : 0
  calc.isTherePenName.value = hasPens.value ? 'Будет' : 'Не будет'
  calc.penProvided.value = provided.value
  calc.penInstalled.value = hasPens.value ? 'manufacturer' : ''
  calc.additionalPenId.value = null
  calc.additionalPenMaterialItemId.value = null
  calc.additionalPenStreetId.value = null
  calc.additionalPenYardId.value = null
  calc.penColorId.value = null
  calc.additionalPenColor.value = ''
  calc.additionalPenMarking.value = ''
  calc.penColor.value = ''
  const params: Parameters<typeof appendAdditionalPenSideSummary>[0] = []
  for (const [index, side] of sides.entries()) {
    const id = usesCatalog(side) ? side.id : null
    const pen = sidePens.value[index]
    const preserveAppearance = id != null && (props.configuration || !isCurrentCatalogSide(side))
    const note = additionalPenModeHasNote(side.mode) ? side.note.trim() : ''
    const colorId = (pen?.mountingType === 'threaded' || preserveAppearance) ? side.colorId : null
    const color = pen?.colors.find(item => item.id === colorId)
    const previousMarking = side.code === 'street' ? calc.additionalPenStreetMarking.value : calc.additionalPenYardMarking.value
    const previousColor = side.code === 'street' ? calc.additionalPenStreetColorName.value : calc.additionalPenYardColorName.value
    const marking = preserveAppearance ? previousMarking : pen?.marking ?? ''
    const colorName = preserveAppearance ? previousColor : pen ? color?.name ?? 'Цвет каркаса' : ''
    if (side.code === 'street') {
      calc.additionalPenStreetMode.value = side.mode
      calc.additionalPenStreetNote.value = note
      calc.additionalPenStreetMaterialItemId.value = id
      calc.additionalPenStreetColorId.value = colorId
      calc.additionalPenStreetMarking.value = marking
      calc.additionalPenStreetColorName.value = colorName
    } else {
      calc.additionalPenYardMode.value = side.mode
      calc.additionalPenYardNote.value = note
      calc.additionalPenYardMaterialItemId.value = id
      calc.additionalPenYardColorId.value = colorId
      calc.additionalPenYardMarking.value = marking
      calc.additionalPenYardColorName.value = colorName
    }
    appendAdditionalPenSideSummary(params, { side: side.code, mode: side.mode, id, marking, color: colorName, note })
  }
  if (hasPens.value && sides.every(side => side.mode === null)) {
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
    captureRef(calc.additionalPenStreetMode),
    captureRef(calc.additionalPenYardMode),
    captureRef(calc.additionalPenStreetNote),
    captureRef(calc.additionalPenYardNote),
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
const saving = ref(false)
const context = calc.getCurrentProductRowContext()
let mounted = true
onBeforeUnmount(() => { mounted = false })
function isCurrent(): boolean {
  const active = calc.getCurrentProductRowContext()
  return mounted && active.orderId === context.orderId && active.productRowId === context.productRowId
    && active.modelId === context.modelId
}

async function save(): Promise<boolean> {
  if (!isCurrent() || saving.value || validationError()) return false
  let persisted = false
  saving.value = true
  try {
    const basePayload = calc.getBaseSavePayload()
    const restorePersistedSelection = capturePersistedSelection()
    syncFields()
    const payload = { ...basePayload,
        additionalPenSidesConfigured: 1,
        additionalPenStreetMode: calc.additionalPenStreetMode.value,
        additionalPenYardMode: calc.additionalPenYardMode.value,
        additionalPenStreetNote: calc.additionalPenStreetNote.value || null,
        additionalPenYardNote: calc.additionalPenYardNote.value || null,
        additionalPenStreetMaterialItemId: calc.additionalPenStreetMaterialItemId.value,
        additionalPenStreetColorId: calc.additionalPenStreetColorId.value,
        additionalPenYardMaterialItemId: calc.additionalPenYardMaterialItemId.value,
        additionalPenYardColorId: calc.additionalPenYardColorId.value,
        isTherePen: calc.isTherePen.value,
        penProvided: calc.penProvided.value || null,
        penInstalled: calc.penInstalled.value || null,
        additionalPenMaterialItemId: null, penColorId: null }
    const commit = capturePersistedSelection()
    restorePersistedSelection()
    await saveWicketData(payload)
    if (!isCurrent()) return false
    commit()
    persisted = true
    if (calc.priceRetail.value && !incompleteCatalog.value) {
      const result = await recalculate({ ...context, productType: calc.productType.value, model: calc.model.value })
      if (!isCurrent()) return false
      calc.updatePriceBlock(result.priceDealer, result.priceRetail)
    }
    error.value = ''
    return true
  } catch {
    if (isCurrent()) error.value = persisted
      ? 'Ручки сохранены, но не удалось обновить цену. Повторите попытку.'
      : 'Не удалось сохранить ручки. Повторите попытку.'
    return false
  } finally {
    saving.value = false
  }
}
const draftFields = Object.fromEntries(sides.flatMap(side => ([
  'id', 'colorId', 'mode', 'note', 'touched',
] as const).map(field => [`${side.code}.${field}`, toRef(side, field)])))
const draft = useWicketStepDraft(context,
  props.configuration ? 'page10' : props.catalogSide === 'yard' ? 'page_pen_catalog_yard' : 'page_pen_catalog',
  draftFields,
)

function changed() {
  revision++
  error.value = ''
}
function soleCatalogColor(pen?: PenItem) {
  return pen?.mountingType === 'threaded' && !pen.canUseFrameColor && pen.colors.length === 1
    ? pen.colors[0]
    : undefined
}

function selectMode(index: number, mode: AdditionalPenMode) {
  const side = sides[index]!
  if (side.mode !== mode) side.note = ''
  side.mode = mode
  side.touched = true
  changed()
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
function colorItems(pen: PenItem) {
  const colors = pen.colors.map(color => ({ id: color.id, label: color.label ?? color.name, hex: color.hex }))
  return pen.canUseFrameColor ? [{ id: 'frame', label: 'Цвет каркаса', hex: calc.colorShieldHex.value }, ...colors] : colors
}
function selectColor(index: number, value: string | number | undefined) {
  if (value === undefined) return
  sides[index]!.colorId = value === 'frame' ? null : Number(value)
  changed()
}
async function validateAndSave(): Promise<boolean> {
  submitted.value = true
  if (validationError()) return false
  let currentRevision: number
  do {
    currentRevision = revision
    const values = draft.snapshot()
    if (!await save()) return false
    draft.confirmed(values)
    // Edits made during a request must also finish before navigation.
  } while (currentRevision !== revision)
  return true
}
const { validateBeforeLeave: checkSelection, next: continueToNext } = createStepLeaveAttempt(validateAndSave, () => emit('next'))
defineExpose({
  validateBeforeLeave: (direction?: 'back' | 'forward') => !saving.value && (direction === 'back' || (direction === 'forward' ? !draft.hasChanges() : checkSelection())),
})
onMounted(async () => {
  calc.setActivePage(props.configuration ? 'page10' : props.catalogSide === 'yard' ? 'page_pen_catalog_yard' : 'page_pen_catalog')
  if (props.configuration) {
    draft.restore()
    return
  }
  try {
    penItems.value = (await getAdditionalPens(calc.modelId.value)).items
    sides.forEach((side, index) => {
      if (!isCurrentCatalogSide(side)) return
      const pen = sidePens.value[index]
      const color = fixedColors.value[index]
      if (color) side.colorId = color.id
      else if (pen?.mountingType === 'threaded' && pen.canUseFrameColor && !pen.colors.length) side.colorId = null
    })
  } catch { loadFailed.value = true } finally {
    if (!loadFailed.value) draft.restore()
    loading.value = false
  }
})
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="sticky-header-fill sticky top-0 z-10 pb-2 bg-gray-50 border-b border-gray-200 flex items-center justify-between flex-wrap gap-2">
      <B24Button label="Назад" color="air-secondary" @click="emit('back')" />
      <span class="text-2xl font-bold flex-1 text-center">{{ configuration ? 'Дополнительные ручки' : catalogTitle }}</span>
      <B24Button label="Далее" :disabled="saving || !!validationError()" color="air-secondary" @click="continueToNext" />
    </div>
    <p v-if="legacyPending && !legacyResolved" role="status">Ранее выбрана одна ручка без указания стороны: {{ legacyDescription }}. Выберите сторону или укажите «Не требуется» с обеих сторон.</p>
    <p v-if="error" class="text-sm text-red-600" role="alert">{{ error }}</p>
    <template v-if="configuration">
      <section v-for="(side, index) in sides" :key="side.code" class="flex flex-col gap-3">
        <h2 class="text-lg font-semibold wicket-field-heading">{{ side.label }}</h2>
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 wicket-choice-group" role="group" :aria-label="side.label">
          <button v-for="option in ADDITIONAL_PEN_MODES" :key="option.value" type="button"
            :data-testid="`pen-mode-${side.code}-${option.value}`"
            :aria-pressed="side.mode === option.value"
            class="wicket-option-button"
            @click="selectMode(index, option.value)">
            {{ option.label }}
          </button>
        </div>
        <label v-if="additionalPenModeHasNote(side.mode)" class="flex flex-col gap-2">
          <span class="font-semibold wicket-field-heading">Примечание</span>
          <textarea v-model="side.note" required :aria-invalid="isNoteMissing(side)" rows="4" maxlength="1000" :name="`${side.code}-pen-note`"
            :placeholder="side.mode === 'custom' ? 'Опишите форму, размеры и крепление нестандартной ручки' : 'Укажите модель, размеры и крепление ручки заказчика'"
            class="w-full rounded border border-gray-300 bg-white px-3 py-2 aria-invalid:border-red-500" @input="changed" />
          <span v-if="isNoteMissing(side)" role="alert" class="text-sm text-red-600">Заполните примечание для ручки {{ side.code === 'street' ? 'с улицы' : 'со двора' }}</span>
        </label>
      </section>
    </template>
    <p v-else-if="loading">Загрузка...</p>
    <p v-else-if="loadFailed" role="alert">Не удалось загрузить справочник ручек. Повторите открытие шага.</p>
    <template v-else>
      <template v-for="(side, index) in sides" :key="side.code">
      <section v-if="isCurrentCatalogSide(side) && usesCatalog(side)" class="flex flex-col gap-3">
        <h2 v-if="!catalogSide" class="text-center text-lg font-semibold wicket-field-heading">{{ side.label }}</h2>
        <MaterialFilterMenu v-model="catalogFilter[side.code]" label="Наименование"
          search-placeholder="Поиск по наименованию" :options="catalogFilterOptions" />
        <p v-if="submitted && catalogChoiceError(side)" role="alert" class="text-sm text-red-600">{{ catalogChoiceError(side) }}</p>
        <div class="catalog-table-container" tabindex="0" role="region" :aria-label="side.label">
          <table class="catalog-table pen-table">
            <thead>
              <tr>
                <th scope="col" class="catalog-table-choice">Выбрать</th>
                <MaterialSortHeader code="marking" label="Наименование"
                  :direction="catalogSort[side.code].sortColumn.value === 'marking' ? catalogSort[side.code].sortDirection.value : undefined"
                  @sort="catalogSort[side.code].sortBy" />
                <th scope="col" class="pen-photo">Фото</th>
                <MaterialSortHeader v-if="showPrices" code="price" label="Цена" class="pen-price text-right"
                  :direction="catalogSort[side.code].sortColumn.value === 'price' ? catalogSort[side.code].sortDirection.value : undefined"
                  @sort="catalogSort[side.code].sortBy" />
              </tr>
            </thead>
            <tbody>
              <tr v-if="side.mode === null" :class="{ selected: side.id == null && (!legacyPending || side.touched) && (!side.needsMapping || side.touched) }">
                <td class="catalog-table-choice">
                  <input :name="`${side.code}-pen`" type="checkbox" value="none" aria-label="Не требуется"
                    :checked="side.id == null && (!legacyPending || side.touched) && (!side.needsMapping || side.touched)"
                    @change="selectPenFromCheckbox(index, null, $event)" />
                </td>
                <td>Не требуется</td>
                <td>—</td>
                <td v-if="showPrices" class="text-right">—</td>
              </tr>
              <tr v-if="!catalogSort[side.code].sortedRows.value.length">
                <td :colspan="showPrices ? 4 : 3" class="text-center text-sm text-gray-600">Ручки не найдены</td>
              </tr>
              <template v-for="pen in catalogSort[side.code].sortedRows.value" :key="pen.materialItemId">
                <tr class="catalog-table-hoverable"
                  :class="{ selected: side.id === pen.materialItemId }">
                  <td class="catalog-table-choice">
                    <input :name="`${side.code}-pen`" type="checkbox" :value="pen.materialItemId" :aria-label="pen.marking"
                      :checked="side.id === pen.materialItemId" @change="selectPenFromCheckbox(index, pen.materialItemId, $event)" />
                  </td>
                  <td><span class="line-clamp-2 font-semibold" :title="pen.marking">{{ pen.marking }}</span></td>
                  <td>
                    <ImageViewer v-if="pen.imageUrls?.length" :title="pen.marking" :images="pen.imageUrls" enlarge compact />
                    <span v-else aria-label="Фото нет">—</span>
                  </td>
                  <td v-if="showPrices" class="text-right whitespace-nowrap" :data-pen-price="`${side.code}-${pen.materialItemId}`">
                    {{ formatMaterialPrice(pen.price) }}
                  </td>
                </tr>
                <tr v-if="side.id === pen.materialItemId" class="bg-gray-50">
                  <td :colspan="showPrices ? 4 : 3" class="pen-color-cell">
                    <p v-if="fixedColors[index]" class="flex items-center gap-2 text-sm text-gray-600">
                      <ColorSwatch :hex="fixedColors[index]?.hex" />
                      Цвет ручки: {{ fixedColors[index]?.label ?? fixedColors[index]?.name }}
                    </p>
                    <label v-else-if="pen.mountingType === 'threaded'
                      && pen.colors.length > (pen.canUseFrameColor ? 0 : 1)" class="flex flex-col gap-2">
                      <span class="font-semibold wicket-field-heading">Цвет ручки</span>
                      <ColorSelectMenu :data-testid="`${side.code}-pen-color`"
                        :model-value="side.colorId ?? (pen.canUseFrameColor ? 'frame' : undefined)"
                        :items="colorItems(pen)" :aria-required="!pen.canUseFrameColor"
                        aria-label="Цвет ручки" placeholder="Выберите цвет"
                        @update:model-value="selectColor(index, $event)" />
                    </label>
                    <p v-else-if="pen.mountingType === 'threaded' && !pen.canUseFrameColor"
                      class="text-sm text-gray-600">Для ручки нет доступных цветов</p>
                    <p v-else class="text-sm text-gray-600">Окрашивается в цвет каркаса</p>
                    <p v-if="submitted && catalogColorError(side, pen)" role="alert" class="text-sm text-red-600">{{ catalogColorError(side, pen) }}</p>
                  </td>
                </tr>
              </template>
            </tbody>
          </table>
        </div>
      </section>
      </template>
    </template>
  </div>
</template>

<style scoped>
.pen-table { min-width: 360px; table-layout: fixed; }
.pen-table th { height: 44px; padding: 6px 12px; }
.pen-table td { height: 88px; padding: 6px 12px; }
.pen-table .pen-color-cell { height: auto; padding: 8px 12px; }
.pen-photo { width: 100px; }
.pen-price { width: 120px; }
</style>
