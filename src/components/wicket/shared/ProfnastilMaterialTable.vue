<script setup lang="ts">
import { selectRequiredTableRow } from './requiredTableSelection'
import MaterialSortHeader from './MaterialSortHeader.vue'
import { numericMaterialValue, useMaterialTableSort } from './materialTableSort'
import './catalogTable.css'
import { formatMaterialPrice } from './materialPrice'
import { computed, ref, watch } from 'vue'
import type { ProfnastilRow, SidingPagination } from '../../../app/api/wicket'
import MaterialFilterMenu from './MaterialFilterMenu.vue'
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
function goToPage(page: number): void { emit('page', page) }

function typeLabel(row: ProfnastilRow): string {
  return row.profileTypeName || row.material || row.name || '—'
}

const nameSearch = ref('')
const query = computed(() => nameSearch.value.trim().toLocaleLowerCase('ru'))
function matchesName(row: ProfnastilRow): boolean {
  return typeLabel(row).toLocaleLowerCase('ru').includes(query.value)
}
const matchingRows = computed(() => query.value ? props.rows.filter(matchesName) : props.rows)
const filteredPagination = computed(() => {
  if (!query.value) return props.pagination
  const { page, pageSize } = props.pagination
  const totalCount = matchingRows.value.length
  const pageCount = pageSize > 0 ? Math.max(1, Math.ceil(totalCount / pageSize)) : 1
  return { page: Math.min(page, pageCount), pageSize, pageCount, totalCount }
})
watch(query, () => goToPage(1))

const columns = [
  { code: 'selected', label: 'Выбор', value: isSelected },
  { code: 'profileTypeName', label: 'Наименование', value: typeLabel },
  { code: 'profnastilForm', label: 'Форма', value: (row: ProfnastilRow) => row.profnastilFormTitle ?? '' },
  { code: 'typeOfCoating', label: 'Тип покрытия', value: (row: ProfnastilRow) => row.typeOfCoating },
  { code: 'price', label: 'Цена за м²', value: (row: ProfnastilRow) => numericMaterialValue(row.priceM2) },
]
const { sortColumn, sortDirection, sortedRows, sortBy } = useMaterialTableSort(() => matchingRows.value, columns, () => filteredPagination.value, () => goToPage(1))
const displayedRows = computed(() => {
  const selected = props.selectedRow
  const matchesProfile = !props.filters.materials.length || props.filters.materials.includes(String(selected?.profileTypeId))
  return selected && matchesProfile && matchesName(selected) && !sortedRows.value.some(isSelected)
    ? [selected, ...sortedRows.value]
    : sortedRows.value
})
</script>

<template>
  <div class="flex flex-col gap-3">
    <div :key="profnastilFilterDataUrl" class="flex gap-2 flex-wrap bg-gray-50 py-2 px-1 rounded border border-gray-200">
      <input v-model="nameSearch" type="search" aria-label="Наименование" placeholder="Наименование"
        class="min-w-48 flex-1 rounded-md border border-gray-200 bg-white px-3 text-sm focus:outline-none focus:ring-1 focus:ring-blue-500" />
      <MaterialFilterMenu label="Форма" :url="profnastilFilterDataUrl" data-key="profnastilForm"
        :model-value="filters.profnastilForm ?? []" @update:model-value="updateFilter('profnastilForm', $event)" />
      <MaterialFilterMenu
        label="Тип покрытия"
        :url="profnastilFilterDataUrl"
        data-key="typeOfCoating"
        :model-value="filters.typeOfCoating" @update:model-value="updateFilter('typeOfCoating', $event)"
      />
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
            <td :colspan="columns.length" class="text-center py-4 text-gray-400">Загрузка...</td>
          </tr>

          <template v-for="row in displayedRows" :key="String(row.id)">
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
              <td class="font-semibold">{{ typeLabel(row) }}</td>
              <td>{{ row.profnastilFormTitle || '—' }}</td>
              <td>{{ row.typeOfCoating }}</td>
              <td class="text-right whitespace-nowrap">{{ formatMaterialPrice(row.priceM2) }}</td>
            </tr>
            <tr v-if="isSelected(row) && $slots.appearance" class="bg-gray-50">
              <td :colspan="columns.length"><slot name="appearance" /></td>
            </tr>
          </template>

          <tr v-if="!loading && displayedRows.length === 0">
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
        Записей: {{ filteredPagination.totalCount }},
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
