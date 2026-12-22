<script setup lang="ts">
import { useWicketDrawingPreview } from '../drawing/wicketDrawingPreview'
import { useMaterialStepConfirmation } from '../shared/useMaterialStepConfirmation'
import { selectRequiredTableRow } from '../shared/requiredTableSelection'
import MaterialSortHeader from '../shared/MaterialSortHeader.vue'
import { loadMaterialTable, numericMaterialValue, useMaterialTableSort } from '../shared/materialTableSort'
import { formatMaterialPrice } from '../shared/materialPrice'
import { onBeforeUnmount, ref, reactive, watch, onMounted, computed } from 'vue'
import { useCalculation } from '../../../composables/useCalculation'
import { getProfnastilTable, saveWicketData, recalculate, type ProfnastilRow, type SidingPagination } from '../../../app/api/wicket'
import MaterialFilterMenu from '../shared/MaterialFilterMenu.vue'
import { wicketProfnastilFilterDataUrl } from '../shared/wicketMaterialApiPaths'

const emit = defineEmits<{
  (e: 'next'): void
  (e: 'back'): void
}>()

const calc = useCalculation()

const selectionAttempted = ref(false)

const profnastilFilterDataUrl = computed(() => wicketProfnastilFilterDataUrl(calc.modelId.value))

const filters = reactive({
  materials: [] as string[],
  typeOfCoating: [] as string[],
})

const rows         = ref<ProfnastilRow[]>([])
const selectedRow  = ref<ProfnastilRow | null>(null)
const tableLoading = ref(false)
const pagination   = ref<SidingPagination>({ page: 1, pageSize: 100, totalCount: 0, pageCount: 1 })

let tableRevision = 0
onBeforeUnmount(() => { tableRevision++ })
async function loadTable() {
  const revision = ++tableRevision
  const current = () => revision === tableRevision
  tableLoading.value = true
  try {
    const modelId = calc.modelId.value
    const requestFilters = { ...filters }
    const result = await loadMaterialTable(page => getProfnastilTable(modelId, requestFilters, page), current)
    if (!current()) return
    rows.value        = result.table
    pagination.value  = result.pagination
  } catch (e) {
    if (!current()) return
    console.warn('getProfnastilTable недоступен:', e)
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

watch(() => calc.idFacade.value, async (val) => {
  if (!val) return
  const saved = restoreFromCalc()
  if (saved && !selectedRow.value) {
    selectedRow.value = saved
  }
}, { immediate: true })

function restoreFromCalc(): ProfnastilRow | null {
  if (!calc.idFacade.value) return null
  return {
    id:            calc.idFacade.value,
    drawingProfile: calc.fillingProfileFacade.value,
    drawingProfileProblem: calc.fillingProfileFacadeProblem.value,
    name:          calc.materialFacade.value,
    material:      calc.materialFacade.value,
    thickness:     calc.thicknessFacade.value,
    typeOfCoating: calc.typeOfCoatingFacade.value,
    coatingHex: calc.coatingFacadeHex.value,
    coatingImage: calc.coatingFacadeImage.value,
  }
}

useWicketDrawingPreview(() => {
  const row = selectedRow.value
  if (!row) return {}
  return {
    idFacade: row.id,
    coatingFacadeHex: row.coatingHex ?? '',
    coatingFacadeImage: row.coatingImage ?? '',
  }
})

async function save(row: ProfnastilRow): Promise<boolean> {
  try {
    await saveWicketData({
      ...calc.getBaseSavePayload(),
      idFacade:                row.id,
      materialFacadeGlob:     calc.materialFacadeGlob.value,
      materialFacade:          row.material,
      thicknessFacade:         String(row.thickness),
      typeOfCoatingFacade:   row.typeOfCoating,
    })
  } catch (e) {
    console.warn('saveWicketData недоступен:', e)
    return false
  }
  calc.idFacade.value                = row.id
  calc.materialFacade.value          = row.material
  calc.formFacade.value              = ''
  calc.thicknessFacade.value         = String(row.thickness)
  calc.typeOfCoatingFacade.value   = row.typeOfCoating
  calc.colorFacade.value             = ''
  calc.coatingFacadeHex.value        = row.coatingHex ?? ''
  calc.coatingFacadeImage.value      = row.coatingImage ?? ''

  calc.updateOrCreateBlock('fillingFacade', [
    { paramCode: 'material', name: 'Материал',                value: row.material },
    { paramCode: 'sheetThickness', name: 'Толщина листа',           value: String(row.thickness) },
    { paramCode: 'coating', name: 'Тип покрытия',            value: row.typeOfCoating },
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
  calc.getCurrentProductRowContext(), 'page2_facade_profnastil', selectedRow, rows,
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

function isSelected(row: ProfnastilRow) {
  return selectedRow.value?.id === row.id
}

function onContinue() {
  if (!selectedRow.value) {
    selectionAttempted.value = true
    return
  }
  void confirmation.confirm()
}

onMounted(async () => {
  calc.setActivePage('page2_facade_profnastil')
  await loadTable()
  confirmation.restore()
})

function materialName(row: ProfnastilRow): string {
  return (row.materialTitle === undefined ? (row.material || row.name) : row.materialTitle) || '—'
}

const columns = [
  { code: 'selected', label: 'Выбор', value: isSelected },
  { code: 'material', label: 'Наименование', value: (row: ProfnastilRow) => materialName(row) },
  { code: 'typeOfCoating', label: 'Тип покрытия', value: (row: ProfnastilRow) => row.typeOfCoating },
  { code: 'price', label: 'Цена за м²', value: (row: ProfnastilRow) => numericMaterialValue(row.priceM2) },
]
const { sortColumn, sortDirection, sortedRows, sortBy } = useMaterialTableSort(() => rows.value, columns, () => pagination.value, () => goToPage(1))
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
        label="Материал"
        :url="profnastilFilterDataUrl"
        data-key="materialTitle"
        v-model="filters.materials"
      />
      <MaterialFilterMenu
        label="Тип покрытия"
        :url="profnastilFilterDataUrl"
        data-key="typeOfCoating"
        v-model="filters.typeOfCoating"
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
            <td colspan="4" class="text-center py-4 text-gray-400">Загрузка...</td>
          </tr>

          <tr
            v-if="selectedRow && !sortedRows.some(row => String(row.id) === String(selectedRow!.id))"
            class="bg-blue-100"
          >
            <td class="border border-gray-300 px-2 py-1 text-center">
              <input type="checkbox" checked class="accent-blue-600" @click.prevent />
            </td>
            <td class="border border-gray-300 px-2 py-1">{{ selectedRow.material }}</td>
            <td class="border border-gray-300 px-2 py-1">{{ selectedRow.typeOfCoating }}</td>
            <td class="border border-gray-300 px-2 py-1 text-right whitespace-nowrap">{{ formatMaterialPrice(selectedRow.priceM2) }}</td>
          </tr>

          <tr
            v-for="row in sortedRows"
            :key="row.id"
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
            <td class="border border-gray-300 px-2 py-1">{{ materialName(row) }}</td>
            <td class="border border-gray-300 px-2 py-1">{{ row.typeOfCoating }}</td>
            <td class="border border-gray-300 px-2 py-1 text-right whitespace-nowrap">{{ formatMaterialPrice(row.priceM2) }}</td>
          </tr>

          <tr v-if="!tableLoading && rows.length === 0 && !selectedRow">
            <td colspan="4" class="text-center py-4 text-gray-400">Нет данных</td>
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
