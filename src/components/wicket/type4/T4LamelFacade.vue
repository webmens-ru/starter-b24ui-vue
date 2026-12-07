<script setup lang="ts">
import MaterialSortHeader from '../shared/MaterialSortHeader.vue'
import { loadMaterialTable, numericMaterialValue, useMaterialTableSort } from '../shared/materialTableSort'
import { onBeforeUnmount, ref, reactive, watch, onMounted, computed } from 'vue'
import { useCalculation } from '../../../composables/useCalculation'
import { getLamelTable, saveWicketData, recalculate, type LamelRow, type SidingPagination } from '../../../app/api/wicket'
import ColorSelectMenu from '../shared/ColorSelectMenu.vue'
import T4FilterDropdown from './T4FilterDropdown.vue'
import { wicketLamelFilterDataUrl } from '../shared/wicketMaterialApiPaths'

const emit = defineEmits<{
  (e: 'next'): void
  (e: 'back'): void
}>()

const calc = useCalculation()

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
  companies:     [] as string[],
  materials:     [] as string[],
  width:         [] as string[],
  typeOfCoating: [] as string[],
  colors:        [] as string[],
})

const rows         = ref<LamelRow[]>([])
const selectedRow  = ref<LamelRow | null>(null)
const tableLoading = ref(false)
const savingSelection = ref(false)
const selectionSaveFailed = ref(false)
const currentPage  = ref(1)
let tableRevision = 0
onBeforeUnmount(() => { tableRevision++ })
const pagination   = ref<SidingPagination>({ page: 1, pageSize: 100, totalCount: 0, pageCount: 1 })

async function loadTable() {
  const revision = ++tableRevision
  const current = () => revision === tableRevision
  tableLoading.value = true
  try {
    const modelId = calc.modelId.value
    const requestFilters = { ...filters }
    const result = await loadMaterialTable(page => getLamelTable(modelId, requestFilters, page), current)
    if (!current()) return
    rows.value = result.table
    const savedRow = result.table.find(row => String(row.id) === String(calc.idFacade.value))
    if (savedRow) selectedRow.value = savedRow
    pagination.value  = result.pagination
    currentPage.value = result.pagination.page
  } catch (e) {
    if (!current()) return
    console.warn('getLamelTable недоступен:', e)
    rows.value = []
  } finally {
    if (current()) tableLoading.value = false
  }
}

function goToPage(page: number) {
  if (page < 1 || page > pagination.value.pageCount) return
  currentPage.value = page
  pagination.value.page = page
}

watch(filters, () => {
  currentPage.value = 1
  loadTable()
}, { deep: true })

// Restore the saved material without issuing a new save on reopening.
watch(() => calc.idFacade.value, id => {
  if (!id) {
    selectedRow.value = null
  } else if (String(id) !== String(selectedRow.value?.id ?? '')) {
    selectedRow.value = rows.value.find(row => String(row.id) === String(id)) ?? restoreFromCalc()
  }
}, { immediate: true })

const colorItems = computed(() => selectedRow.value?.colors ?? [])
const selectedColorId = computed(() => calc.colorFacadeId.value ?? undefined)

async function selectColor(id: number | string | undefined) {
  const row = selectedRow.value
  const color = row?.colors?.find(item => String(item.id) === String(id))
  if (!row || !color || savingSelection.value) return
  calc.colorFacadeId.value = color.id
  calc.colorFacade.value = color.label
  calc.colorFacadeHex.value = color.hex ?? ''
  calc.colorFacadeImage.value = color.image ?? ''
  if (await save(row)) await doRecalculate()
}

function restoreFromCalc(): LamelRow | null {
  if (!calc.idFacade.value) return null
  return {
    id:            calc.idFacade.value,
    company:       calc.materialSupplierFacade.value,
    material:      calc.materialFacade.value,
    width:         calc.thicknessFacade.value,
    concaveSideSelectable: calc.lamelConcaveSideSelectable.value,
    typeOfCoating: calc.typeOfCoatingFacade.value,
    color:         calc.colorFacade.value,
  }
}

async function save(row: LamelRow): Promise<boolean> {
  savingSelection.value = true
  selectionSaveFailed.value = false
  calc.lamelConcaveSideSelectable.value = row.concaveSideSelectable === true
  calc.lamelWorkingWidthFacade.value = Number(row.workingWidth) || null
  if (!calc.lamelConcaveSideSelectable.value) calc.lamelConcaveSide.value = 'street'
  calc.idFacade.value                = row.id
  calc.materialSupplierFacade.value = row.company
  calc.materialFacade.value          = row.material
  calc.formFacade.value              = ''
  // width сохраняем в поле thicknessFacade (общая колонка ассортимента)
  calc.thicknessFacade.value         = String(row.width)
  calc.typeOfCoatingFacade.value   = row.typeOfCoating

  calc.updateOrCreateBlock('fillingFacade', [
    { paramCode: 'materialManufacturer', name: 'Производитель материала', value: row.company },
    { paramCode: 'material', name: 'Материал',                value: row.material },
    { paramCode: 'lamellaWidth', name: 'Ширина ламели',           value: String(row.width) },
    { paramCode: 'coating', name: 'Тип покрытия',            value: row.typeOfCoating },
    { paramCode: 'color', name: 'Цвет',                    value: calc.colorFacade.value },
  ], 'Заполнение (фасад)')

  try {
    await saveWicketData({
      ...calc.getBaseSavePayload(),
      idFacade:                row.id,
      lamelConcaveSide:         calc.lamelConcaveSide.value,
      materialFacadeGlob:     calc.materialFacadeGlob.value,
      materialSupplierFacade: row.company,
      materialFacade:          row.material,
      widthLamelFacade:        String(row.width),
      typeOfCoatingFacade:   row.typeOfCoating,
      colorFacade:             calc.colorFacade.value,
      colorFacadeId:           calc.colorFacadeId.value,
    })
    return true
  } catch {
    selectionSaveFailed.value = true
    openModal('Не удалось сохранить заполнение. Нажмите «Далее», чтобы повторить.')
    return false
  } finally {
    savingSelection.value = false
  }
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

async function selectRow(row: LamelRow) {
  if (savingSelection.value) return
  if (String(calc.idFacade.value) !== String(row.id)) calc.lamelConcaveSide.value = 'street'
  selectedRow.value = row
  calc.lamelConcaveSideSelectable.value = row.concaveSideSelectable === true
  const matched = row.colors?.find(color => String(color.id) === String(calc.colorFacadeId.value))
  const color = matched ?? (row.colors?.length === 1 ? row.colors[0] : undefined)
  if (color) {
    await selectColor(color.id)
  } else {
    calc.colorFacadeId.value = null
    calc.colorFacade.value = ''
    calc.colorFacadeHex.value = ''
    calc.colorFacadeImage.value = ''
  }
}

function deselectRow() {
  if (savingSelection.value) return
  selectedRow.value = null
  calc.idFacade.value = ''
  calc.lamelConcaveSideSelectable.value = false
  calc.lamelConcaveSide.value = 'street'
}

function isSelected(row: LamelRow) {
  return String(selectedRow.value?.id ?? '') === String(row.id)
}

async function onContinue() {
  const row = selectedRow.value
  if (savingSelection.value) return
  if (!row) {
    openModal('Вы не заполнили этот блок!')
    return
  }
  if (!calc.colorFacadeId.value && !calc.colorFacade.value) {
    openModal('Выберите цвет ламелей!')
    return
  }
  if (selectionSaveFailed.value && !await save(row)) return
  calc.lamelConcaveSideSelectable.value = row.concaveSideSelectable === true
  emit('next')
}

onMounted(async () => {
  calc.setActivePage('page2_facade_lamel')
  await loadTable()
})

const columns = [
  { code: 'selected', label: 'Выбрать', value: isSelected },
  { code: 'company', label: 'Производитель материала', value: (row: LamelRow) => row.company },
  { code: 'material', label: 'Материал', value: (row: LamelRow) => row.material },
  { code: 'width', label: 'Ширина ламели', value: (row: LamelRow) => numericMaterialValue(row.width) },
  { code: 'typeOfCoating', label: 'Тип покрытия', value: (row: LamelRow) => row.typeOfCoating },
  { code: 'color', label: 'Цвет', value: (row: LamelRow) => row.color },
  { code: 'price', label: 'Цена', value: (row: LamelRow) => numericMaterialValue(row.price) },
]
const { sortColumn, sortDirection, sortedRows, sortBy } = useMaterialTableSort(() => rows.value, columns, () => pagination.value, () => goToPage(1))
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
      <B24Button label="Далее"  color="air-secondary" :disabled="savingSelection" @click="onContinue" />
    </div>

    <div class="flex gap-2 flex-wrap bg-gray-50 py-2 px-1 rounded border border-gray-200">
      <T4FilterDropdown
        label="Производитель материала"
        :url="lamelFilterDataUrl"
        data-key="company"
        v-model="filters.companies"
      />
      <T4FilterDropdown
        label="Материал"
        :url="lamelFilterDataUrl"
        data-key="material"
        v-model="filters.materials"
      />
      <T4FilterDropdown
        label="Ширина ламели"
        :url="lamelFilterDataUrl"
        data-key="width"
        v-model="filters.width"
      />
      <T4FilterDropdown
        label="Тип покрытия"
        :url="lamelFilterDataUrl"
        data-key="typeOfCoating"
        v-model="filters.typeOfCoating"
      />
      <T4FilterDropdown
        label="Цвет"
        :url="lamelFilterDataUrl"
        data-key="color"
        v-model="filters.colors"
      />
    </div>

    <div v-if="selectedRow && colorItems.length">
      <label class="block font-semibold mb-2">Цвет ламелей</label>
      <ColorSelectMenu :model-value="selectedColorId" :items="colorItems" :disabled="savingSelection" placeholder="Выберите цвет" @update:model-value="selectColor" />
    </div>

    <div class="overflow-x-auto">
      <table class="w-full border-collapse text-sm">
        <thead class="sticky top-0 z-[9] bg-gray-100">
          <tr>
            <MaterialSortHeader v-for="column in columns" :key="column.code"
              class="border border-gray-300 px-2 py-1 text-left" :code="column.code" :label="column.label"
              :direction="sortColumn === column.code ? sortDirection : undefined"
              :disabled="tableLoading" @sort="sortBy" />
          </tr>
        </thead>
        <tbody>
          <tr v-if="tableLoading">
            <td colspan="7" class="text-center py-4 text-gray-400">Загрузка...</td>
          </tr>

          <tr
            v-if="selectedRow && !sortedRows.some(row => String(row.id) === String(selectedRow!.id))"
            class="bg-blue-100"
          >
            <td class="border border-gray-300 px-2 py-1 text-center">
              <input type="checkbox" checked :disabled="savingSelection" class="accent-blue-600" @change="deselectRow" />
            </td>
            <td class="border border-gray-300 px-2 py-1">{{ selectedRow.company }}</td>
            <td class="border border-gray-300 px-2 py-1">{{ selectedRow.material }}</td>
            <td class="border border-gray-300 px-2 py-1">{{ selectedRow.width }}</td>
            <td class="border border-gray-300 px-2 py-1">{{ selectedRow.typeOfCoating }}</td>
            <td class="border border-gray-300 px-2 py-1">{{ selectedRow.color }}</td>
            <td class="border border-gray-300 px-2 py-1">{{ selectedRow.price ?? '' }}</td>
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
                :disabled="savingSelection"
                class="accent-blue-600"
                @change="isSelected(row) ? deselectRow() : selectRow(row)"
              />
            </td>
            <td class="border border-gray-300 px-2 py-1">{{ row.company }}</td>
            <td class="border border-gray-300 px-2 py-1">{{ row.material }}</td>
            <td class="border border-gray-300 px-2 py-1">{{ row.width }}</td>
            <td class="border border-gray-300 px-2 py-1">{{ row.typeOfCoating }}</td>
            <td class="border border-gray-300 px-2 py-1">{{ row.color }}</td>
            <td class="border border-gray-300 px-2 py-1">{{ row.price ?? '' }}</td>
          </tr>

          <tr v-if="!tableLoading && rows.length === 0 && !selectedRow">
            <td colspan="7" class="text-center py-4 text-gray-400">Нет данных</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div
      v-if="pagination.pageCount > 1"
      class="flex items-center justify-between gap-3 pt-1"
    >
      <span class="text-sm text-gray-500">
        Записей: {{ pagination.totalCount }},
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
