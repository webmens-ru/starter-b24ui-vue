<script setup lang="ts">
import { useWicketDrawingPreview } from '../drawing/wicketDrawingPreview'
import { selectRequiredTableRow } from '../shared/requiredTableSelection'
import MaterialSortHeader from '../shared/MaterialSortHeader.vue'
import { loadMaterialTable, numericMaterialValue, useMaterialTableSort } from '../shared/materialTableSort'
import '../shared/catalogTable.css'
import { formatMaterialPrice } from '../shared/materialPrice'
import { ref, reactive, watch, onMounted, onBeforeUnmount, computed } from 'vue'
import { useCalculation } from '../../../composables/useCalculation'
import { parseFillingDrawingDescriptor } from '../../../app/api/fillingDrawingProfiles'
import { getSidingTable, saveWicketData, recalculate, type SidingRow, type SidingPagination } from '../../../app/api/wicket'
import MaterialFilterMenu from '../shared/MaterialFilterMenu.vue'
import FillingAppearanceFields from '../shared/FillingAppearanceFields.vue'
import { wicketSidingFilterDataUrl } from '../shared/wicketMaterialApiPaths'
import { createStepLeaveAttempt } from '../stepLeaveAttempt'

import { useWicketStepDraft } from '../wicketStepDraft'

const emit = defineEmits<{
  (e: 'next'): void
  (e: 'back'): void
}>()

const calc = useCalculation()

// ─── Модальное окно ───────────────────────────────────────────────────────────
const selectionAttempted = ref(false)

// ─── Фильтры ────────────────────────────────────────────────────────────────
const sidingFilterDataUrl = computed(() => wicketSidingFilterDataUrl(calc.modelId.value))

const filters = reactive({
  materials:      [] as string[],
  form:           [] as string[],
  sidingForm:     [] as string[],
  typeOfCoating:  [] as string[],
})

// ─── Таблица ─────────────────────────────────────────────────────────────────
const rows         = ref<SidingRow[]>([])
const selectedRow  = ref<SidingRow | null>(null)
const tableLoading = ref(false)
let tableRevision = 0
let disposed = false
const catalogContext = computed(() => JSON.stringify([calc.orderId.value, calc.productRowId.value, calc.modelId.value, calc.materialYardGlob.value]))
onBeforeUnmount(() => { disposed = true; tableRevision++ })
watch(catalogContext, () => {
  tableRevision++
  rows.value = []
  selectedRow.value = null
  void loadTable()
})
const pagination   = ref<SidingPagination>({ page: 1, pageSize: 100, totalCount: 0, pageCount: 1 })
const appearanceFields = ref<Array<{ validate: () => boolean; colorValid: boolean }>>([])
const appearanceSaving = ref(false)
const appearanceSaveFailed = ref(false)
const selectedId = ref<string | null>(null)
const colorSelection = {
  id: ref(calc.colorYardId.value),
  name: ref(calc.colorYard.value),
  hex: ref(calc.colorYardHex.value),
  image: ref(calc.colorYardImage.value),
}
const draft = useWicketStepDraft(calc.getCurrentProductRowContext(), 'page2_yard_siding', {
  selectedId, colorId: colorSelection.id, color: colorSelection.name,
  colorHex: colorSelection.hex, colorImage: colorSelection.image,
})

async function loadTable() {
  const revision = ++tableRevision
  const context = catalogContext.value
  const current = () => !disposed && revision === tableRevision && context === catalogContext.value
  tableLoading.value = true
  try {
    const modelId = calc.modelId.value
    const requestFilters = { ...filters }
    const result = await loadMaterialTable(page => getSidingTable(modelId, requestFilters, page), current)
    if (!current()) return
    rows.value       = result.table
    pagination.value = result.pagination
  } catch (e) {
    if (!current()) return
    console.warn('getSidingTable недоступен:', e)
    rows.value = []
  } finally {
    if (current()) tableLoading.value = false
  }
}

function goToPage(page: number) {
  if (page < 1 || page > pagination.value.pageCount) return
  pagination.value.page = page
}

watch(filters, () => {
  loadTable()
}, { deep: true })

// Восстановление при загрузке данных (редактирование): id_yard может появиться после монтирования
watch(() => calc.idYard.value, (val) => {
  if (!val) return
  const saved = restoreFromCalc()
  if (saved && !selectedRow.value) {
    selectedRow.value = saved
  }
}, { immediate: true })

// ─── Восстановление сохранённой строки ───────────────────────────────────────
function restoreFromCalc(): SidingRow | null {
  if (!calc.idYard.value) return null
  return {
    id:            calc.idYard.value,
    manufacturerId: calc.manufacturerYardId.value,
    manufacturerName: calc.materialSupplierYard.value,
    drawingProfile: calc.fillingProfileYard.value,
    drawingProfileProblem: calc.fillingProfileYardProblem.value,
    material:      calc.materialYard.value,
    form:          calc.formYard.value,
    sidingFormTitle: calc.formYard.value,
    typeOfCoating: calc.typeOfCoatingYard.value,
    coatingHex:    calc.coatingYardHex.value,
    coatingImage:  calc.coatingYardImage.value,
    reliefImage:   calc.reliefYardImage.value,
    reliefAlongMode: calc.reliefYardAlongMode.value,
    reliefAcrossMode: calc.reliefYardAcrossMode.value,
  }
}

// ─── Сохранение ──────────────────────────────────────────────────────────────
useWicketDrawingPreview(() => {
  const row = selectedRow.value
  if (!row) return {}
  const descriptor = parseFillingDrawingDescriptor(row.drawingProfile, row.drawingProfileProblem)
  return {
    idYard: row.id,
    colorYardHex: colorSelection.hex.value,
    colorYardImage: colorSelection.image.value,
    fillingProfileYard: descriptor.profile,
    fillingProfileYardProblem: descriptor.problem,
    coatingYardHex: row.coatingHex ?? '',
    coatingYardImage: row.coatingImage ?? '',
    reliefYardImage: row.reliefImage ?? '',
    reliefYardAlongMode: row.reliefAlongMode ?? ('stretch' as const),
    reliefYardAcrossMode: row.reliefAcrossMode ?? ('repeat' as const),
  }
})

async function save(row: SidingRow): Promise<boolean> {
  try {
    await saveWicketData({
      ...calc.getBaseSavePayload(),
      idYard:                  row.id,
      manufacturerYardId:      row.manufacturerId ?? null,
      colorYardId:             colorSelection.id.value,
      materialYardGlob:       calc.materialYardGlob.value ?? calc.materialFacadeGlob.value,
      materialSupplierYard:   row.manufacturerName ?? '',
      materialYard:             row.material,
      formYard:                row.sidingFormTitle || '—',
      typeOfCoatingYard:     row.typeOfCoating,
      colorYard:               colorSelection.name.value,
    })
  } catch (e) {
    console.warn('saveWicketData недоступен:', e)
    return false
  }
  calc.manufacturerYardId.value = row.manufacturerId ?? null
  calc.materialSupplierYard.value = row.manufacturerName ?? ''
  calc.colorYardId.value = colorSelection.id.value
  calc.colorYard.value = colorSelection.name.value
  calc.colorYardHex.value = colorSelection.hex.value
  calc.colorYardImage.value = colorSelection.image.value
  const descriptor = parseFillingDrawingDescriptor(row.drawingProfile, row.drawingProfileProblem)
  calc.fillingProfileYard.value = descriptor.profile
  calc.fillingProfileYardProblem.value = descriptor.problem
  calc.sidingTypeYardId.value = row.sidingTypeId ?? null
  calc.typeOfCoatingYardId.value = row.typeOfCoatingId ?? null
  calc.profileTypeYardId.value = null
  calc.idYard.value                = row.id
  calc.materialYard.value          = row.material
  calc.formYard.value              = row.sidingFormTitle || '—'
  calc.typeOfCoatingYard.value   = row.typeOfCoating
  calc.coatingYardHex.value        = row.coatingHex ?? ''
  calc.coatingYardImage.value      = row.coatingImage ?? ''
  calc.reliefYardImage.value       = row.reliefImage ?? ''
    calc.reliefYardAlongMode.value = row.reliefAlongMode ?? 'stretch'
    calc.reliefYardAcrossMode.value = row.reliefAcrossMode ?? 'repeat'

  updateSummary(row)

  return true
}

function updateSummary(row: SidingRow): void {
  calc.updateOrCreateBlock('fillingYard', [
    { paramCode: 'materialManufacturer', name: 'Производитель материала', value: calc.materialSupplierYard.value },
    { paramCode: 'material', name: 'Материал',                value: row.material },
    { paramCode: 'form', name: 'Форма', value: row.sidingFormTitle || '—' },
    { paramCode: 'coating', name: 'Тип покрытия',            value: row.typeOfCoating },
    { paramCode: 'color', name: 'Цвет',                    value: calc.colorYard.value },
  ], 'Заполнение (двор)')
}

async function doRecalculate() {
  if (!calc.priceRetail.value) return
  try {
    const result = await recalculate({
      orderId: Number(calc.number.value),
      productRowId: calc.getCurrentProductRowContext().productRowId,
      productType:       calc.productType.value,
      model:              calc.model.value,
      modelId:           calc.modelId.value,
    })
    calc.updatePriceBlock(result.priceDealer, result.priceRetail)
  } catch (e) {
    console.error('Ошибка пересчёта:', e)
  }
}

// ─── Выбор строки ────────────────────────────────────────────────────────────
function selectRow(row: SidingRow): void {
  if (appearanceSaving.value || String(selectedRow.value?.id) === String(row.id)) return
  selectedRow.value = row
  selectedId.value = String(row.id)
  appearanceSaveFailed.value = false
}

function isSelected(row: SidingRow) {
  return selectedRow.value !== null
    && String(selectedRow.value.id) === String(row.id)
}

// ─── Навигация ────────────────────────────────────────────────────────────────
async function validateStep(): Promise<boolean> {
  if (appearanceSaving.value) return false
  if (!selectedRow.value) {
    selectionAttempted.value = true
    return false
  }
  if (!(appearanceFields.value[0]?.validate() ?? false)) return false
  const values = draft.snapshot()
  appearanceSaving.value = true
  appearanceSaveFailed.value = false
  try {
    if (!await save(selectedRow.value)) {
      appearanceSaveFailed.value = true
      return false
    }
    draft.confirmed(values)
    await doRecalculate()
    return true
  } finally { appearanceSaving.value = false }
}

const { validateBeforeLeave, next: onContinue } = createStepLeaveAttempt(
  validateStep,
  () => emit('next'),
)

defineExpose({ validateBeforeLeave: (direction?: 'back' | 'forward') =>
  direction === 'back' || (direction === 'forward'
    ? !draft.hasChanges() && !appearanceSaving.value && selectedRow.value !== null
    : validateBeforeLeave()),
})

// ─── Монтирование ────────────────────────────────────────────────────────────
onMounted(async () => {
  const page = calc.materialYardGlob.value === 'profnastil'
    ? 'page2_yard_profnastil'
    : 'page2_yard_siding'
  calc.setActivePage(page)
  // Восстановление из calc — через watch(id_yard) с immediate: true
  await loadTable()
  selectedId.value = selectedRow.value ? String(selectedRow.value.id) : null
  draft.restore()
  const restored = rows.value.find(row => String(row.id) === selectedId.value)
  if (restored) selectedRow.value = restored
})

function sidingDisplayName(row: SidingRow): string {
  return (row.sidingTypeMarking === undefined ? row.material : row.sidingTypeMarking) || '—'
}

const columns = [
  { code: 'selected', label: 'Выбор', value: isSelected },
  { code: 'material', label: 'Наименование', value: (row: SidingRow) => sidingDisplayName(row) },
  { code: 'sidingFormTitle', label: 'Форма', value: (row: SidingRow) => row.sidingFormTitle ?? '—' },
  { code: 'typeOfCoating', label: 'Тип покрытия', value: (row: SidingRow) => row.typeOfCoating },
  { code: 'price', label: 'Цена за м²', value: (row: SidingRow) => numericMaterialValue(row.priceM2) },
]
const { sortColumn, sortDirection, sortedRows, sortBy } = useMaterialTableSort(() => rows.value, columns, () => pagination.value, () => goToPage(1))
const displayedRows = computed(() => {
  const selected = selectedRow.value
  return selected && !sortedRows.value.some(isSelected) ? [selected, ...sortedRows.value] : sortedRows.value
})
</script>

<template>
  <div class="flex flex-col gap-3">


    <!-- Заголовок + кнопки -->
    <div class="sticky-header-fill sticky top-0 z-10 pb-2 bg-gray-50 border-b border-gray-200 flex items-center justify-between flex-wrap gap-2">
      <B24Button label="Назад"  color="air-secondary" @click="emit('back')" />
      <span class="text-3xl font-bold flex-1 text-center">Заполнение (двор)</span>
      <B24Button
        label="Далее"
        color="air-secondary"
        :disabled="appearanceSaving || !selectedRow || !appearanceFields[0]?.colorValid"
        @click="onContinue"
      />
    </div>

    <!-- Фильтры -->
    <div class="flex gap-2 flex-wrap bg-gray-50 py-2 px-1 rounded border border-gray-200">
      <MaterialFilterMenu
        label="Наименование"
        search-placeholder="Поиск по наименованию"
        :url="sidingFilterDataUrl"
        data-key="sidingType"
        v-model="filters.form"
      />
      <MaterialFilterMenu
        label="Форма"
        :url="sidingFilterDataUrl"
        data-key="sidingForm"
        v-model="filters.sidingForm"
      />
      <MaterialFilterMenu
        label="Тип покрытия"
        :url="sidingFilterDataUrl"
        data-key="typeOfCoating"
        v-model="filters.typeOfCoating"
      />
    </div>

    <!-- Таблица -->
    <p v-if="selectionAttempted && !selectedRow" role="alert" class="text-sm text-red-700">Выберите материал заполнения</p>
    <div class="catalog-table-container filling-table-scroll" tabindex="0" :aria-busy="tableLoading">
      <table class="catalog-table">
        <thead class="sticky top-0 z-[9]">
          <tr>
            <MaterialSortHeader v-for="column in columns" :key="column.code"
              :class="column.code === 'price' ? 'text-right whitespace-nowrap' : column.code === 'selected' ? 'catalog-table-choice' : 'text-left'"
              :code="column.code" :label="column.label" :disabled="tableLoading"
              :direction="sortColumn === column.code ? sortDirection : undefined" @sort="sortBy" />
          </tr>
        </thead>
        <tbody>
          <tr v-if="tableLoading">
            <td :colspan="columns.length" class="text-center py-4 text-gray-400">Загрузка...</td>
          </tr>

          <template v-for="row in displayedRows" :key="row.id">
            <tr
              class="catalog-table-hoverable"
              :class="{ selected: isSelected(row) }"
            >
              <td class="text-center">
                <input
                  type="checkbox"
                  :checked="isSelected(row)"
                  class="accent-blue-600"
                  @change="selectRequiredTableRow($event, isSelected(row), () => selectRow(row))"
                />
              </td>
              <td class="font-semibold">{{ sidingDisplayName(row) }}</td>
              <td>{{ row.sidingFormTitle ?? '—' }}</td>
              <td>{{ row.typeOfCoating }}</td>
              <td class="text-right whitespace-nowrap">{{ formatMaterialPrice(row.priceM2) }}</td>
            </tr>
            <tr v-if="isSelected(row)" class="bg-gray-50">
              <td :colspan="columns.length">
                <FillingAppearanceFields
                  ref="appearanceFields"
                  :model-id="calc.modelId.value"
                  material-group="siding"
                  :show-manufacturer="false"
                  :siding-id="row.id"
                  side="yard"
                  full-width
                  :color-selection="colorSelection"
                  reconcile-color-on-load
                  :disabled="appearanceSaving"
                />
              </td>
            </tr>
          </template>

          <tr v-if="!tableLoading && rows.length === 0 && !selectedRow">
            <td :colspan="columns.length" class="text-center py-4 text-gray-400">Нет данных</td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Пагинация -->
    <div
      v-if="pagination.pageCount > 1"
      class="flex items-center justify-between gap-3 pt-1"
    >
      <span class="text-sm text-gray-500">
        Записей {{ pagination.totalCount }},
        страница {{ pagination.page }} из {{ pagination.pageCount }}
      </span>
      <div class="flex items-center gap-1">
        <button
          class="px-2 py-1 text-sm rounded border border-gray-300 bg-white hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          :disabled="pagination.page <= 1"
          @click="goToPage(1)"
        >«</button>
        <button
          class="px-2 py-1 text-sm rounded border border-gray-300 bg-white hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          :disabled="pagination.page <= 1"
          @click="goToPage(pagination.page - 1)"
        >‹</button>
        <button
          class="px-2 py-1 text-sm rounded border border-gray-300 bg-white hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          :disabled="pagination.page >= pagination.pageCount"
          @click="goToPage(pagination.page + 1)"
        >›</button>
        <button
          class="px-2 py-1 text-sm rounded border border-gray-300 bg-white hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          :disabled="pagination.page >= pagination.pageCount"
          @click="goToPage(pagination.pageCount)"
        >»</button>
      </div>
    </div>

    <div
      v-if="appearanceSaveFailed"
      data-testid="appearance-save-error"
      class="flex items-center justify-between gap-3 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800"
    >
      <span>Не удалось сохранить оформление. Повторите попытку.</span>
      <button
        data-testid="appearance-save-retry"
        type="button"
        class="rounded border border-red-400 bg-white px-3 py-1 disabled:opacity-50"
        :disabled="appearanceSaving"
        @click="onContinue"
      >
        Повторить
      </button>
    </div>

  </div>
</template>
