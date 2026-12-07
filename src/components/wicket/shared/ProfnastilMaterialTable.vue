<script setup lang="ts">
import MaterialSortHeader from './MaterialSortHeader.vue'
import { numericMaterialValue, useMaterialTableSort } from './materialTableSort'
import './catalogTable.css'
import { formatMaterialPrice } from './materialPrice'
import { computed } from 'vue'
import type { ProfnastilRow, SidingPagination } from '../../../app/api/wicket'
import FilterDropdown from '../type1/FilterDropdown.vue'
import { wicketProfnastilFilterDataUrl } from './wicketMaterialApiPaths'

type Filters = { profnastilForm?: string[]; materials: string[]; typeOfCoating: string[] }
const props = defineProps<{
  modelId: string | number
  rows: ProfnastilRow[]
  selectedRow: ProfnastilRow | null
  loading: boolean
  filters: Filters
  pagination: SidingPagination
}>()
const emit = defineEmits<{
  (event: 'select', row: ProfnastilRow): void
  (event: 'deselect'): void
  (event: 'page', page: number): void
  (event: 'update:filters', filters: Filters): void
}>()
const profnastilFilterDataUrl = computed(() => wicketProfnastilFilterDataUrl(props.modelId))
function updateFilter(key: keyof Filters, values: string[]): void {
  emit('update:filters', { ...props.filters, [key]: values })
}
function isSelected(row: ProfnastilRow): boolean {
  return props.selectedRow !== null && String(props.selectedRow.id) === String(row.id)
}
function selectRow(row: ProfnastilRow): void { emit('select', row) }
function deselectRow(): void { emit('deselect') }
function goToPage(page: number): void { emit('page', page) }

function typeLabel(row: ProfnastilRow): string {
  return row.profileTypeName || row.material || row.name || '—'
}

const columns = [
  { code: 'selected', label: 'Выбрать', value: isSelected },
  { code: 'profileTypeName', label: 'Тип профнастила', value: typeLabel },
  { code: 'typeOfCoating', label: 'Тип покрытия', value: (row: ProfnastilRow) => row.typeOfCoating },
  { code: 'price', label: 'Цена за м²', value: (row: ProfnastilRow) => numericMaterialValue(row.priceM2) },
]
const { sortColumn, sortDirection, sortedRows, sortBy } = useMaterialTableSort(() => props.rows, columns, () => props.pagination, () => goToPage(1))
</script>

<template>
  <div class="flex flex-col gap-3">
    <div class="flex gap-2 flex-wrap bg-gray-50 py-2 px-1 rounded border border-gray-200">
      <FilterDropdown label="Форма" :url="profnastilFilterDataUrl" data-key="profnastilForm"
        :model-value="filters.profnastilForm ?? []" @update:model-value="updateFilter('profnastilForm', $event)" />
      <FilterDropdown
        label="Тип"
        :url="profnastilFilterDataUrl"
        data-key="material"
        :model-value="filters.materials" @update:model-value="updateFilter('materials', $event)"
      />
      <FilterDropdown
        label="Тип покрытия"
        :url="profnastilFilterDataUrl"
        data-key="typeOfCoating"
        :model-value="filters.typeOfCoating" @update:model-value="updateFilter('typeOfCoating', $event)"
      />
    </div>

    <slot name="appearance" />

    <div class="catalog-table-container">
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
            <td :colspan="columns.length" class="text-center py-4 text-gray-400">Загрузка...</td>
          </tr>

          <tr
            v-if="selectedRow && !sortedRows.some(isSelected)"
            class="selected catalog-table-hoverable"
          >
            <td class="text-center">
              <input type="checkbox" checked class="accent-blue-600" @change="deselectRow" />
            </td>
            <td class="font-semibold">{{ typeLabel(selectedRow) }}</td>
            <td>{{ selectedRow.typeOfCoating }}</td>
            <td class="text-right whitespace-nowrap">{{ formatMaterialPrice(selectedRow.priceM2) }}</td>
          </tr>

          <tr
            v-for="row in sortedRows"
            :key="row.id"
            class="catalog-table-hoverable"
            :class="{ selected: isSelected(row) }"
          >
            <td class="text-center">
              <input
                type="checkbox"
                :checked="isSelected(row)"
                class="accent-blue-600"
                @change="isSelected(row) ? deselectRow() : selectRow(row)"
              />
            </td>
            <td class="font-semibold">{{ typeLabel(row) }}</td>
            <td>{{ row.typeOfCoating }}</td>
            <td class="text-right whitespace-nowrap">{{ formatMaterialPrice(row.priceM2) }}</td>
          </tr>

          <tr v-if="!loading && rows.length === 0 && !selectedRow">
            <td :colspan="columns.length" class="text-center py-4 text-gray-400">Нет данных</td>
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
