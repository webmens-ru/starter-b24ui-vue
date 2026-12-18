<script setup lang="ts">
import { useWicketDrawingPreview } from '../drawing/wicketDrawingPreview'
import { useWicketStepDraft } from '../wicketStepDraft'
import { selectRequiredTableRow } from '../shared/requiredTableSelection'
import MaterialSortHeader from '../shared/MaterialSortHeader.vue'
import { loadMaterialTable, numericMaterialValue, useMaterialTableSort } from '../shared/materialTableSort'
import '../shared/catalogTable.css'
import { formatMaterialPrice } from '../shared/materialPrice'
import { ref, reactive, watch, onMounted, computed } from 'vue'
import { useCalculation } from '../../../composables/useCalculation'
import { getLamelTable, saveWicketData, type LamelRow, type SidingPagination } from '../../../app/api/wicket'
import ColorSelectMenu from '../shared/ColorSelectMenu.vue'
import MaterialFilterMenu from '../shared/MaterialFilterMenu.vue'
import { useLamelNameSearch } from './useLamelNameSearch'
import { wicketLamelFilterDataUrl } from '../shared/wicketMaterialApiPaths'

const emit = defineEmits<{
  (e: 'next'): void
  (e: 'back'): void
}>()

const calc = useCalculation()

const colorAttempted = ref(false)
const selectionAttempted = ref(false)
const showModal  = ref(false)
const modalTitle = ref('Внимание')
const modalMsg   = ref('')

function openModal(msg: string, title = 'Внимание') {
  modalTitle.value = title
  modalMsg.value   = msg
  showModal.value  = true
}

const lamelFilterDataUrl = computed(() => wicketLamelFilterDataUrl(calc.modelId.value))

const filters = reactive({
  typeOfCoating: [] as string[],
})

const rows         = ref<LamelRow[]>([])
const selectedRow  = ref<LamelRow | null>(null)
const tableLoading = ref(false)
const savingSelection = ref(false)
const pagination   = ref<SidingPagination>({ page: 1, pageSize: 100, totalCount: 0, pageCount: 1 })

let tableRevision = 0
async function loadTable() {
  const revision = ++tableRevision
  const current = () => revision === tableRevision
  tableLoading.value = true
  try {
    const modelId = calc.modelId.value
    const requestFilters = { companies: [], materials: [], width: [], colors: [], ...filters }
    const result = await loadMaterialTable(page => getLamelTable(modelId, requestFilters, page), current)
    if (!current()) return
    rows.value        = result.table
    const selected = result.table.find(row => String(row.id) === String(draftId.value))
    if (selected) selectedRow.value = selected
    pagination.value  = result.pagination
  } catch (e) {
    if (!current()) return
    console.warn('getLamelTable недоступен:', e)
    rows.value = []
  } finally {
    if (current()) tableLoading.value = false
  }
}

const { nameSearch, matchesName, matchingRows, filteredPagination, goToPage } = useLamelNameSearch(rows, pagination)

watch(filters, () => {
  loadTable()
}, { deep: true })

async function loadSelectedPalette() {
  const selectedId = draftId.value
  if (!selectedId) return
  try {
    const result = await getLamelTable(calc.modelId.value, {
      companies: [], materials: [], width: [], typeOfCoating: [], colors: [], materialIds: [selectedId],
    }, 1)
    if (String(draftId.value) !== String(selectedId)) return
    const selected = result.table.find(row => String(row.id) === String(selectedId))
    if (selected) selectedRow.value = selected
  } catch (error) {
    console.warn('Не удалось загрузить палитру сохранённого материала:', error)
  }
}

const draftId = ref(calc.idFacade.value)
const draftColorId = ref(calc.colorFacadeId.value)
const draft = useWicketStepDraft({ orderId: calc.orderId.value || calc.number.value || 0, productRowId: calc.productRowId.value, modelId: calc.modelId.value },
  'page2_facade_lamel', { draftId, draftColorId })
const colorItems = computed(() => {
  const palette = selectedRow.value?.colors ?? []
  const currentId = draftColorId.value
  if (currentId !== null && currentId !== '' && !palette.some(color => String(color.id) === String(currentId))) {
    return [...palette, { id: currentId, label: calc.colorFacade.value || 'Сохранённый цвет', disabled: true }]
  }
  return palette
})
const selectedColorId = computed(() => draftColorId.value ?? undefined)
const storedColorLabel = computed(() => String(selectedRow.value?.id ?? '') === String(calc.idFacade.value ?? '') ? calc.colorFacade.value : '')
const colorReady = computed(() => !!storedColorLabel.value || selectedRow.value?.colors?.some(color => String(color.id) === String(draftColorId.value)) === true)


useWicketDrawingPreview(() => {
  const row = selectedRow.value
  if (!row) return {}
  const color = row.colors?.find(item => String(item.id) === String(draftColorId.value))
  const currentMaterial = String(row.id) === String(calc.idFacade.value)
  const storedColor = currentMaterial && String(draftColorId.value) === String(calc.colorFacadeId.value)
  const workingWidth = Number(row.workingWidth)
  return {
    idFacade: row.id,
    colorFacade: color?.label ?? (storedColor ? calc.colorFacade.value : ''),
    colorFacadeHex: color?.hex ?? (storedColor ? calc.colorFacadeHex.value : ''),
    colorFacadeImage: color?.image ?? (storedColor ? calc.colorFacadeImage.value : ''),
    lamelWorkingWidthFacade: Number.isFinite(workingWidth) && workingWidth > 0 ? workingWidth : null,
    lamelConcaveSideSelectable: row.concaveSideSelectable === true,
    lamelConcaveSide: row.concaveSideSelectable && currentMaterial ? calc.lamelConcaveSide.value : 'street' as const,
    reliefFacadeImage: row.reliefImage ?? '',
    reliefFacadeAlongMode: row.reliefAlongMode ?? ('stretch' as const),
    reliefFacadeAcrossMode: row.reliefAcrossMode ?? ('repeat' as const),
  }
})

function selectColor(value: string | number | undefined): void {
  const color = selectedRow.value?.colors?.find(item => String(item.id) === String(value))
  if (color && !savingSelection.value) draftColorId.value = color.id
}

function restoreFromCalc(): LamelRow | null {
  if (!calc.idFacade.value) return null
  return {
    id:            calc.idFacade.value,
    company:       calc.materialSupplierFacade.value,
    material:      calc.materialFacade.value,
    width:         calc.lamelWorkingWidthFacade.value ?? '',
    workingWidth: calc.lamelWorkingWidthFacade.value,
    concaveSideSelectable: calc.lamelConcaveSideSelectable.value,
    typeOfCoating: calc.typeOfCoatingFacade.value,
    color:         calc.colorFacade.value,
    reliefImage: calc.reliefFacadeImage.value,
    reliefAlongMode: calc.reliefFacadeAlongMode.value,
    reliefAcrossMode: calc.reliefFacadeAcrossMode.value,
  }
}

function applyDrawingMetadata(row: LamelRow) {
  calc.lamelConcaveSideSelectable.value = row.concaveSideSelectable === true
  if (!calc.lamelConcaveSideSelectable.value) calc.lamelConcaveSide.value = 'street'
  const width = Number(row.workingWidth)
  calc.lamelWorkingWidthFacade.value = row.workingWidth != null && Number.isFinite(width) && width > 0 ? width : null
  calc.reliefFacadeImage.value = row.reliefImage ?? ''
  calc.reliefFacadeAlongMode.value = row.reliefAlongMode ?? 'stretch'
  calc.reliefFacadeAcrossMode.value = row.reliefAcrossMode ?? 'repeat'
}

async function save(row: LamelRow): Promise<boolean> {
  if (savingSelection.value) return false
  const color = row.colors?.find(item => String(item.id) === String(draftColorId.value))
  const colorLabel = color?.label ?? (String(row.id) === String(calc.idFacade.value) ? calc.colorFacade.value : '')
  const concaveSide = row.concaveSideSelectable && String(calc.idFacade.value) === String(row.id) ? calc.lamelConcaveSide.value : 'street'
  savingSelection.value = true
  try {
    await saveWicketData({
      ...calc.getBaseSavePayload(),
      idFacade:                row.id,
      lamelConcaveSide:         concaveSide,
      materialFacadeGlob:     calc.materialFacadeGlob.value,
      materialSupplierFacade: row.company,
      materialFacade:          row.material,
      typeOfCoatingFacade:   row.typeOfCoating,
      colorFacade:             colorLabel,
      colorFacadeId:           draftColorId.value,
    })
    calc.colorFacadeId.value = draftColorId.value
    calc.colorFacade.value = colorLabel
    if (color) {
      calc.colorFacadeHex.value = color.hex ?? ''
      calc.colorFacadeImage.value = color.image ?? ''
    }
    calc.lamelConcaveSide.value = concaveSide
    applyDrawingMetadata(row)
    calc.idFacade.value                = row.id
    calc.materialSupplierFacade.value = row.company
    calc.materialFacade.value          = row.material
    calc.formFacade.value              = ''
    // width сохраняем в поле thicknessFacade (общая колонка ассортимента)
    calc.thicknessFacade.value         = String(row.width)
    calc.typeOfCoatingFacade.value   = row.typeOfCoating
    // Colour labels are presentation snapshots; the FK is selected independently.

    calc.updateOrCreateBlock('fillingFacade', [
      { paramCode: 'materialManufacturer', name: 'Производитель материала', value: row.company },
      { paramCode: 'material', name: 'Материал',                value: row.material },
      { paramCode: 'lamellaWidth', name: 'Ширина ламели',           value: String(row.width) },
      { paramCode: 'coating', name: 'Тип покрытия',            value: row.typeOfCoating },
      { paramCode: 'color', name: 'Цвет',                    value: calc.colorFacade.value },
    ], 'Заполнение (фасад)')
    return true
  } catch {
    openModal('Не удалось сохранить заполнение. Нажмите «Далее», чтобы повторить.')
    return false
  } finally {
    savingSelection.value = false
  }
}

function selectRow(row: LamelRow): void {
  if (savingSelection.value) return
  const validColor = row.colors?.find(color => String(color.id) === String(draftColorId.value))
  draftColorId.value = validColor?.id ?? null
  draftId.value = row.id
  selectedRow.value = row
}

function isSelected(row: LamelRow) {
  return String(selectedRow.value?.id ?? '') === String(row.id)
}

async function onContinue(): Promise<void> {
  if (savingSelection.value) return
  if (!selectedRow.value) {
    selectionAttempted.value = true
    return
  }
  if (!colorReady.value) {
    colorAttempted.value = true
    return
  }
  const values = draft.snapshot()
  if (!await save(selectedRow.value)) return
  draft.confirmed(values)
  emit('next')
}

defineExpose({ validateBeforeLeave: (direction?: 'back' | 'forward') => !savingSelection.value
  && (direction === 'back' || !draft.hasChanges()) })

onMounted(async () => {
  calc.setActivePage('page2_facade_lamel')
  draft.restore()
  selectedRow.value = String(draftId.value) === String(calc.idFacade.value) ? restoreFromCalc() : null
  await loadTable()
  if (!selectedRow.value?.colors) await loadSelectedPalette()
})

const columns = [
  { code: 'selected', label: 'Выбор', value: isSelected },
  { code: 'material', label: 'Наименование', value: (row: LamelRow) => row.material },
  { code: 'typeOfCoating', label: 'Тип покрытия', value: (row: LamelRow) => row.typeOfCoating },
  { code: 'price', label: 'Цена за м²', value: (row: LamelRow) => numericMaterialValue(row.price) },
]
const { sortColumn, sortDirection, sortedRows, sortBy } = useMaterialTableSort(() => matchingRows.value, columns, () => filteredPagination.value, () => goToPage(1))
const displayedRows = computed(() => {
  const selected = selectedRow.value
  return selected && matchesName(selected) && !sortedRows.value.some(isSelected)
    ? [selected, ...sortedRows.value]
    : sortedRows.value
})
</script>

<template>
  <div class="flex flex-col gap-3">

    <B24Modal
      v-model:open="showModal"
      :title="modalTitle"
      :description="modalMsg"
    >
      <template #footer="{ close }">
        <B24Button color="air-primary" @click="close">Понятно</B24Button>
      </template>
    </B24Modal>

    <div class="sticky-header-fill sticky top-0 z-10 pb-2 bg-gray-50 border-b border-gray-200 flex items-center justify-between flex-wrap gap-2">
      <B24Button label="Назад"  color="air-secondary" @click="emit('back')" />
      <span class="text-3xl font-bold flex-1 text-center">Заполнение (фасад)</span>
      <B24Button label="Далее" color="air-secondary" :disabled="savingSelection || !selectedRow || !colorReady" @click="onContinue" />
    </div>

    <div class="flex gap-2 flex-wrap bg-gray-50 py-2 px-1 rounded border border-gray-200">
      <input v-model="nameSearch" type="search" aria-label="Наименование" placeholder="Наименование"
        class="min-w-48 flex-1 rounded-md border border-gray-200 bg-white px-3 text-sm focus:outline-none focus:ring-1 focus:ring-blue-500" />
      <MaterialFilterMenu
        label="Тип покрытия"
        :url="lamelFilterDataUrl"
        data-key="typeOfCoating"
        v-model="filters.typeOfCoating"
      />
    </div>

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
                  :disabled="savingSelection"
                  class="accent-blue-600"
                  @change="selectRequiredTableRow($event, isSelected(row), () => selectRow(row))"
                />
              </td>
              <td class="font-semibold">{{ row.material }}</td>
              <td>{{ row.typeOfCoating }}</td>
              <td class="text-right whitespace-nowrap">{{ formatMaterialPrice(row.price) }}</td>
            </tr>
            <tr v-if="isSelected(row)" class="bg-gray-50">
              <td :colspan="columns.length">
                <div class="flex flex-col gap-2">
                  <label class="font-semibold wicket-field-heading">Цвет ламелей</label>
                  <ColorSelectMenu :model-value="selectedColorId" :items="colorItems" :disabled="savingSelection" placeholder="Выберите цвет" @update:model-value="selectColor" />
                  <p v-if="colorAttempted && !colorReady" role="alert" class="text-sm text-red-700">Выберите цвет</p>
                  <p v-if="!selectedColorId && storedColorLabel" class="text-sm text-gray-500">Сохранённый цвет — {{ storedColorLabel }}</p>
                </div>
              </td>
            </tr>
          </template>

          <tr v-if="!tableLoading && displayedRows.length === 0">
            <td :colspan="columns.length" class="text-center py-4 text-gray-400">Нет данных</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div
      v-if="filteredPagination.pageCount > 1"
      class="flex items-center justify-between gap-3 pt-1"
    >
      <span class="text-sm text-gray-500">
        Записей {{ filteredPagination.totalCount }},
        страница {{ filteredPagination.page }} из {{ filteredPagination.pageCount }}
      </span>
      <div class="flex items-center gap-1">
        <button class="px-2 py-1 text-sm rounded border border-gray-300 bg-white hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed" :disabled="filteredPagination.page <= 1" @click="goToPage(1)">«</button>
        <button class="px-2 py-1 text-sm rounded border border-gray-300 bg-white hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed" :disabled="filteredPagination.page <= 1" @click="goToPage(filteredPagination.page - 1)">‹</button>
        <button class="px-2 py-1 text-sm rounded border border-gray-300 bg-white hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed" :disabled="filteredPagination.page >= filteredPagination.pageCount" @click="goToPage(filteredPagination.page + 1)">›</button>
        <button class="px-2 py-1 text-sm rounded border border-gray-300 bg-white hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed" :disabled="filteredPagination.page >= filteredPagination.pageCount" @click="goToPage(filteredPagination.pageCount)">»</button>
      </div>
    </div>

  </div>
</template>
