<script setup lang="ts">
import { formatMaterialThickness, formatMillimeters } from '../../../app/millimeterPresentation'
import { useWicketDrawingPreview } from '../drawing/wicketDrawingPreview'
import { useMaterialStepConfirmation } from '../shared/useMaterialStepConfirmation'
import { selectRequiredTableRow } from '../shared/requiredTableSelection'
import FixedFillingColorRow from '../shared/FixedFillingColorRow.vue'
import MaterialSortHeader from '../shared/MaterialSortHeader.vue'
import { loadMaterialTable, numericMaterialValue, useMaterialTableSort } from '../shared/materialTableSort'
import { ref, reactive, watch, onMounted, computed } from 'vue'
import { useCalculation } from '../../../composables/useCalculation'
import { getSpTable, saveWicketData, recalculate, type SpRow, type SidingPagination } from '../../../app/api/wicket'
import MaterialFilterMenu from '../shared/MaterialFilterMenu.vue'
import { wicketSpFilterDataUrl } from '../shared/wicketMaterialApiPaths'

const emit = defineEmits<{
  (e: 'next'): void
  (e: 'back'): void
}>()

const calc = useCalculation()

const selectionAttempted = ref(false)

const spFilterDataUrl = computed(() => wicketSpFilterDataUrl(calc.modelId.value))

const filters = reactive({
  companies:     [] as string[],
  materials:     [] as string[],
  thickness:     [] as string[],
  width:         [] as string[],
  typeOfCoating: [] as string[],
  colors:        [] as string[],
})

const rows         = ref<SpRow[]>([])
const selectedRow  = ref<SpRow | null>(null)
const tableLoading = ref(false)
const pagination   = ref<SidingPagination>({ page: 1, pageSize: 100, totalCount: 0, pageCount: 1 })

let tableRevision = 0
async function loadTable() {
  const revision = ++tableRevision
  const current = () => revision === tableRevision
  tableLoading.value = true
  try {
    const modelId = calc.modelId.value
    const requestFilters = { ...filters }
    const result = await loadMaterialTable(page => getSpTable(modelId, requestFilters, page), current)
    if (!current()) return
    rows.value        = result.table
    pagination.value  = result.pagination
  } catch (e) {
    if (!current()) return
    console.warn('getSpTable недоступен:', e)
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

// Восстановление при загрузке данных (редактирование): id_facade может появиться после монтирования
watch(() => calc.idFacade.value, async (val) => {
  if (!val) return
  const saved = restoreFromCalc()
  if (saved && !selectedRow.value) {
    selectedRow.value = saved
  }
}, { immediate: true })

function restoreFromCalc(): SpRow | null {
  if (!calc.idFacade.value) return null
  return {
    id:            calc.idFacade.value,
    company:       calc.materialSupplierFacade.value,
    material:      calc.materialFacade.value,
    thickness:     calc.thicknessFacade.value,
    width:         '',
    typeOfCoating: calc.typeOfCoatingFacade.value,
    color:         calc.colorFacade.value,
  }
}

useWicketDrawingPreview(() => selectedRow.value ? { idFacade: selectedRow.value.id } : {})

async function save(row: SpRow): Promise<boolean> {
  try {
    await saveWicketData({
      ...calc.getBaseSavePayload(),
      idFacade:                row.id,
      materialFacadeGlob:     calc.materialFacadeGlob.value,
      materialSupplierFacade: row.company,
      materialFacade:          row.material,
      thicknessFacade:         String(row.thickness),
      typeOfCoatingFacade:   row.typeOfCoating,
      colorFacade:             row.color,
    })
  } catch (e) {
    console.warn('saveWicketData недоступен:', e)
    return false
  }
  calc.idFacade.value                = row.id
  calc.materialSupplierFacade.value = row.company
  calc.materialFacade.value          = row.material
  calc.formFacade.value              = ''
  calc.thicknessFacade.value         = String(row.thickness)
  calc.typeOfCoatingFacade.value   = row.typeOfCoating
  calc.colorFacade.value             = row.color

  calc.updateOrCreateBlock('fillingFacade', [
    { paramCode: 'materialManufacturer', name: 'Производитель материала', value: row.company },
    { paramCode: 'material', name: 'Материал',                value: row.material },
    { paramCode: 'sheetThickness', name: 'Толщина листа',           value: String(row.thickness) },
    { paramCode: 'width', name: 'Ширина',                  value: String(row.width) },
    { paramCode: 'coating', name: 'Тип покрытия',            value: row.typeOfCoating },
    { paramCode: 'color', name: 'Цвет',                    value: row.color },
  ], 'Заполнение (фасад)')

  return true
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

const confirmation = useMaterialStepConfirmation(
  calc.getCurrentProductRowContext(), 'page2_facade_sp', selectedRow, rows,
  async row => {
    if (!await save(row)) return false
    await doRecalculate()
    return true
  },
  () => emit('next'),
)
const { select: selectRow, saving, saveError } = confirmation
defineExpose({ validateBeforeLeave: (direction?: 'back' | 'forward') =>
  direction === 'back' || (!saving.value && !confirmation.hasChanges() && selectedRow.value !== null),
})

function isSelected(row: SpRow) {
  return selectedRow.value !== null && String(selectedRow.value.id) === String(row.id)
}

function onContinue() {
  if (!selectedRow.value) {
    selectionAttempted.value = true
    return
  }
  void confirmation.confirm()
}

onMounted(async () => {
  calc.setActivePage('page2_facade_sp')
  await loadTable()
  confirmation.restore()
})

const columns = [
  { code: 'selected', label: 'Выбор', value: isSelected },
  { code: 'material', label: 'Наименование', value: (row: SpRow) => row.material },
  { code: 'company', label: 'Производитель материала', value: (row: SpRow) => row.company },
  { code: 'thickness', label: 'Толщина листа', value: (row: SpRow) => numericMaterialValue(row.thickness) },
  { code: 'width', label: 'Ширина', value: (row: SpRow) => numericMaterialValue(row.width) },
  { code: 'color', label: 'Цвет', value: (row: SpRow) => row.color },
  { code: 'typeOfCoating', label: 'Тип покрытия', value: (row: SpRow) => row.typeOfCoating },
  { code: 'price', label: 'Цена за м²', value: (row: SpRow) => numericMaterialValue(row.priceM2) },
]
const { sortColumn, sortDirection, sortedRows, sortBy } = useMaterialTableSort(() => rows.value, columns, () => pagination.value, () => goToPage(1))
const displayedRows = computed(() => {
  const selected = selectedRow.value
  return selected && !sortedRows.value.some(isSelected) ? [selected, ...sortedRows.value] : sortedRows.value
})
</script>

<template>
  <div class="flex flex-col gap-3">

    <div class="sticky-header-fill sticky top-0 z-10 pb-2 bg-gray-50 border-b border-gray-200 flex items-center justify-between flex-wrap gap-2">
      <B24Button label="Назад"  color="air-secondary" @click="emit('back')" />
      <span class="text-3xl font-bold flex-1 text-center">Заполнение (фасад)</span>
      <B24Button label="Далее" :disabled="saving || !selectedRow"  color="air-secondary" @click="onContinue" />
    </div>
    <p v-if="saveError" role="alert" class="text-sm text-red-600">{{ saveError }}</p>

    <div class="flex gap-2 flex-wrap bg-gray-50 py-2 px-1 rounded border border-gray-200">
      <MaterialFilterMenu
        label="Производитель материала"
        :url="spFilterDataUrl"
        data-key="company"
        v-model="filters.companies"
      />
      <MaterialFilterMenu
        label="Материал"
        :url="spFilterDataUrl"
        data-key="material"
        v-model="filters.materials"
      />
      <MaterialFilterMenu
        label="Толщина листа"
        :url="spFilterDataUrl"
        data-key="thickness"
        v-model="filters.thickness"
      />
      <MaterialFilterMenu
        label="Ширина"
        :url="spFilterDataUrl"
        data-key="width"
        v-model="filters.width"
      />
      <MaterialFilterMenu
        label="Тип покрытия"
        :url="spFilterDataUrl"
        data-key="typeOfCoating"
        v-model="filters.typeOfCoating"
      />
      <MaterialFilterMenu
        label="Цвет"
        :url="spFilterDataUrl"
        data-key="color"
        v-model="filters.colors"
      />
    </div>

    <div class="overflow-x-auto filling-table-scroll" tabindex="0" :aria-busy="tableLoading">
      <p v-if="selectionAttempted && !selectedRow" role="alert" class="text-sm text-red-700">Выберите материал заполнения</p>
      <table class="w-full border-collapse text-sm">
        <thead class="sticky top-0 z-[9] bg-gray-100">
          <tr>
            <MaterialSortHeader v-for="column in columns" :key="column.code"
              :class="'border border-gray-300 px-2 py-1 ' + (column.code === 'price' ? 'text-right whitespace-nowrap' : column.code === 'selected' ? 'text-center' : 'text-left')"
              :code="column.code" :label="column.label" :disabled="tableLoading"
              :direction="sortColumn === column.code ? sortDirection : undefined" @sort="sortBy" />
          </tr>
        </thead>
        <tbody>
          <tr v-if="tableLoading">
            <td colspan="8" class="text-center py-4 text-gray-400">Загрузка...</td>
          </tr>

          <template v-for="row in displayedRows" :key="row.id">
            <tr
              :class="isSelected(row) ? 'bg-blue-100' : 'hover:bg-gray-50'"
            >
              <td class="border border-gray-300 px-2 py-1 text-center">
                <input
                  type="checkbox"
                  :checked="isSelected(row)"
                  class="accent-blue-600"
                  @change="selectRequiredTableRow($event, isSelected(row), () => selectRow(row))"
                />
              </td>
              <td class="border border-gray-300 px-2 py-1">{{ row.material }}</td>
              <td class="border border-gray-300 px-2 py-1">{{ row.company }}</td>
              <td class="border border-gray-300 px-2 py-1">{{ formatMaterialThickness(row.thickness) }}</td>
              <td class="border border-gray-300 px-2 py-1">{{ formatMillimeters(row.width) }}</td>
              <td class="border border-gray-300 px-2 py-1">{{ row.color }}</td>
              <td class="border border-gray-300 px-2 py-1">{{ row.typeOfCoating }}</td>
              <td class="border border-gray-300 px-2 py-1">{{ row.priceM2 ?? '' }}</td>
            </tr>
            <FixedFillingColorRow v-if="isSelected(row)" :color="row.color" :columns="columns.length" />
          </template>

          <tr v-if="!tableLoading && rows.length === 0 && !selectedRow">
            <td colspan="8" class="text-center py-4 text-gray-400">Нет данных</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div
      v-if="pagination.pageCount > 1"
      class="flex items-center justify-between gap-3 pt-1"
    >
      <span class="text-sm text-gray-500">
        Записей {{ pagination.totalCount }},
        страница {{ pagination.page }} из {{ pagination.pageCount }}
      </span>
      <div class="flex items-center gap-1">
        <button class="px-2 py-1 text-sm rounded border border-gray-300 bg-white hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed" :disabled="pagination.page <= 1" @click="goToPage(1)">«</button>
        <button class="px-2 py-1 text-sm rounded border border-gray-300 bg-white hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed" :disabled="pagination.page <= 1" @click="goToPage(pagination.page - 1)">‹</button>
        <button class="px-2 py-1 text-sm rounded border border-gray-300 bg-white hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed" :disabled="pagination.page >= pagination.pageCount" @click="goToPage(pagination.page + 1)">›</button>
        <button class="px-2 py-1 text-sm rounded border border-gray-300 bg-white hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed" :disabled="pagination.page >= pagination.pageCount" @click="goToPage(pagination.pageCount)">»</button>
      </div>
    </div>

  </div>
</template>
