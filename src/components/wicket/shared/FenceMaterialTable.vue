<script setup lang="ts">
import { selectRequiredTableRow } from './requiredTableSelection'
import MaterialSortHeader from './MaterialSortHeader.vue'
import { numericMaterialValue, useMaterialTableSort } from './materialTableSort'
import './catalogTable.css'
import { formatMaterialPrice } from './materialPrice'
import { computed, ref, watch } from 'vue'
import type { FenceRow, SidingPagination } from '../../../app/api/wicket'
import MaterialFilterMenu from './MaterialFilterMenu.vue'
import { wicketFenceFilterDataUrl } from './wicketMaterialApiPaths'

type Filters = { fenceForm?: string[]; typeOfCoating: string[] }
const props = defineProps<{
  lockedMaterial?: { id: string; name: string } | null
  selectedFirst?: boolean
  modelId: string | number
  rows: FenceRow[]
  selectedRow: FenceRow | null
  loading: boolean
  filters: Filters
  pagination: SidingPagination
}>()
const emit = defineEmits<{
  (event: 'select', row: FenceRow): void
  (event: 'page', page: number): void
  (event: 'update:filters', filters: Filters): void
}>()
const fenceFilterDataUrl = computed(() => wicketFenceFilterDataUrl(props.modelId))
function updateFilter(key: keyof Filters, values: string[]): void {
  emit('update:filters', { ...props.filters, [key]: values })
}
function isSelected(row: FenceRow): boolean {
  return props.selectedRow !== null && String(props.selectedRow.id) === String(row.id)
}
function toggleRow(row: FenceRow, event: Event): void {
  if (props.lockedMaterial) return
  selectRequiredTableRow(event, isSelected(row), () => emit('select', row))
}
function goToPage(page: number): void { emit('page', page) }

function materialName(row: FenceRow): string {
  return row.profileMarking ?? row.material ?? ''
}

const nameSearch = ref('')
const query = computed(() => props.lockedMaterial ? '' : nameSearch.value.trim().toLocaleLowerCase('ru'))
function matchesName(row: FenceRow): boolean {
  return materialName(row).toLocaleLowerCase('ru').includes(query.value)
}
const matchingRows = computed(() => query.value ? props.rows.filter(matchesName) : props.rows)
const filteredPagination = computed(() => {
  if (!query.value) return props.pagination
  const totalCount = matchingRows.value.length
  const pageCount = Math.max(1, Math.ceil(totalCount / props.pagination.pageSize))
  return { ...props.pagination, totalCount, pageCount, page: Math.min(props.pagination.page, pageCount) }
})
watch(query, () => goToPage(1))

const columns = [
  { code: 'selected', label: 'Выбор', value: isSelected },
  { code: 'profileMarking', label: 'Наименование', value: materialName },
  { code: 'fenceFormName', label: 'Форма', value: (row: FenceRow) => row.fenceFormName },
  { code: 'typeOfCoating', label: 'Тип покрытия', value: (row: FenceRow) => row.typeOfCoating },
  { code: 'price', label: 'Цена за пог. м', value: (row: FenceRow) => numericMaterialValue(row.price) },
]
const { sortColumn, sortDirection, sortedRows, sortBy } = useMaterialTableSort(
  () => matchingRows.value,
  columns,
  () => filteredPagination.value,
  () => goToPage(1),
  props.selectedFirst ? 'selected' : 'price',
)
const displayedRows = computed(() => {
  const selected = props.selectedRow
  return selected && matchesName(selected) && !sortedRows.value.some(isSelected)
    ? [selected, ...sortedRows.value]
    : sortedRows.value
})
</script>

<template>
  <div class="flex flex-col gap-3">
    <div class="flex gap-2 flex-wrap bg-gray-50 py-2 px-1 rounded border border-gray-200">
      <MaterialFilterMenu v-if="lockedMaterial" :label="`Материал фасада — ${lockedMaterial.name}`"
        :options="[lockedMaterial]" :model-value="[lockedMaterial.id]" :disabled="true" />
      <template v-else>
        <input v-model="nameSearch" type="search" aria-label="Наименование" placeholder="Наименование"
          class="min-w-48 flex-1 rounded-md border border-gray-200 bg-white px-3 text-sm focus:outline-none focus:ring-1 focus:ring-blue-500" />
        <MaterialFilterMenu label="Форма" :url="fenceFilterDataUrl" data-key="fenceForm"
          :model-value="filters.fenceForm ?? []" @update:model-value="updateFilter('fenceForm', $event)" />
        <MaterialFilterMenu
          label="Тип покрытия"
          :url="fenceFilterDataUrl"
          data-key="typeOfCoating"
          :model-value="filters.typeOfCoating" @update:model-value="updateFilter('typeOfCoating', $event)"
        />
      </template>
    </div>

    <div class="catalog-table-container filling-table-scroll" tabindex="0" :aria-busy="loading">
      <table class="catalog-table">
        <thead class="sticky top-0 z-[9]">
          <tr>
            <MaterialSortHeader v-for="column in columns" :key="column.code"
              :class="column.code === 'price' ? 'text-right whitespace-nowrap' : column.code === 'selected' ? 'catalog-table-choice' : 'text-left'"
              :code="column.code" :label="column.label" :disabled="loading"
              :direction="sortColumn === column.code ? sortDirection : undefined" @sort="sortBy" />
          </tr>
        </thead>
        <tbody>
          <tr v-if="loading">
            <td colspan="5" class="text-center py-4 text-gray-400">Загрузка...</td>
          </tr>

          <template v-for="row in displayedRows" :key="String(row.id)">
            <tr
              :class="{ selected: isSelected(row), 'catalog-table-hoverable': !lockedMaterial }"
            >
              <td class="text-center">
                <span v-if="lockedMaterial && isSelected(row)" role="img" aria-label="Выбрано">✓</span>
                <input v-else-if="!lockedMaterial"
                  type="checkbox"
                  :checked="isSelected(row)"
                  class="accent-blue-600"
                  @change="toggleRow(row, $event)"
                />
              </td>
              <td class="font-semibold">{{ materialName(row) || '—' }}</td>
              <td>{{ row.fenceFormName }}</td>
              <td>{{ row.typeOfCoating }}</td>
              <td class="text-right whitespace-nowrap">{{ formatMaterialPrice(row.price) }}</td>
            </tr>
            <tr v-if="isSelected(row) && $slots.appearance" class="bg-gray-50">
              <td :colspan="columns.length">
                <slot name="appearance" />
              </td>
            </tr>
          </template>

          <tr v-if="!loading && displayedRows.length === 0">
            <td colspan="5" class="text-center py-4 text-gray-400">Нет данных</td>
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
