<script setup lang="ts">
import { selectRequiredTableRow } from './requiredTableSelection'
import MaterialFilterMenu from './MaterialFilterMenu.vue'
import MaterialSortHeader from './MaterialSortHeader.vue'
import { numericMaterialValue, useMaterialTableSort } from './materialTableSort'
import { computed, reactive, ref } from 'vue'
import type { LouverMaterial } from '../../../app/api/wicket'
import { formatMaterialPrice } from './materialPrice'
import './catalogTable.css'

const props = defineProps<{
  rows: LouverMaterial[]
  selectedId: number | null
  loading: boolean
  disabled?: boolean
}>()
const emit = defineEmits<{
  (event: 'select', row: LouverMaterial): void
}>()
const filterDefinitions = [
  { key: 'louverFormId', caption: 'Форма', nameKey: 'formName' },
  { key: 'typeOfCoatingId', caption: 'Тип покрытия', nameKey: 'typeOfCoating' },
] as const
const filters = reactive<Record<(typeof filterDefinitions)[number]['key'], string[]>>({
  louverFormId: [], typeOfCoatingId: [],
})
const blocked = computed(() => props.disabled || props.loading)
const filterOptions = computed(() => filterDefinitions.map(filter => {
  const options = new Map<number, string>()
  props.rows.forEach(row => options.set(row[filter.key], row[filter.nameKey]))
  return { ...filter, options: Array.from(options, ([id, name]) => ({ id: String(id), name })) }
}))
const nameSearch = ref('')
const query = computed(() => nameSearch.value.trim().toLocaleLowerCase('ru'))

function matchesName(row: LouverMaterial): boolean {
  return row.material.toLocaleLowerCase('ru').includes(query.value)
}

const visibleRows = computed(() => props.rows.filter(row =>
  matchesName(row) && filterDefinitions.every(filter =>
    filters[filter.key].length === 0 || filters[filter.key].includes(String(row[filter.key])),
  ),
))
function toggle(row: LouverMaterial, event: Event): void {
  if (blocked.value) return
  selectRequiredTableRow(event, props.selectedId === row.id, () => emit('select', row))
}
const columns = [
  { code: 'selected', label: 'Выбор', value: (row: LouverMaterial) => props.selectedId === row.id },
  { code: 'material', label: 'Наименование', value: (row: LouverMaterial) => row.material },
  { code: 'formName', label: 'Форма', value: (row: LouverMaterial) => row.formName },
  { code: 'typeOfCoating', label: 'Тип покрытия', value: (row: LouverMaterial) => row.typeOfCoating },
  { code: 'price', label: 'Цена за пог. м', value: (row: LouverMaterial) => numericMaterialValue(row.price) },
]
const { sortColumn, sortDirection, sortedRows, sortBy } = useMaterialTableSort(() => visibleRows.value, columns)
const displayedRows = computed(() => {
  const selected = props.rows.find(row => row.id === props.selectedId)
  return selected && matchesName(selected) && !visibleRows.value.includes(selected)
    ? [selected, ...sortedRows.value]
    : sortedRows.value
})
</script>

<template>
  <div class="flex flex-col gap-3">
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 w-full bg-gray-50 py-2 px-1 rounded border border-gray-200">
      <input v-model="nameSearch" type="search" aria-label="Наименование" placeholder="Наименование"
        class="w-full min-w-0 rounded-md border border-gray-200 bg-white px-3 text-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
        :disabled="blocked" />
      <MaterialFilterMenu v-for="filter in filterOptions" :key="filter.key"
        v-model="filters[filter.key]" :label="filter.caption" :options="filter.options" :disabled="blocked" />
    </div>
    <div class="catalog-table-container filling-table-scroll" tabindex="0" :aria-busy="loading">
      <table class="catalog-table">
        <thead class="sticky top-0 z-[9]">
          <tr>
            <MaterialSortHeader v-for="column in columns" :key="column.code"
              :class="column.code === 'price' ? 'text-right whitespace-nowrap' : column.code === 'selected' ? 'catalog-table-choice' : 'text-left'"
              :code="column.code" :label="column.label" :disabled="blocked"
              :direction="sortColumn === column.code ? sortDirection : undefined" @sort="sortBy" />
          </tr>
        </thead>
        <tbody>
          <tr v-if="loading"><td colspan="5" class="text-center py-4 text-gray-400" role="status">Загрузка...</td></tr>
          <template v-else>
            <template v-for="row in displayedRows" :key="row.id">
              <tr :data-material-id="row.id"
                class="catalog-table-hoverable" :class="{ selected: selectedId === row.id }"
                :aria-selected="selectedId === row.id" :aria-disabled="blocked">
                <td class="text-center">
                  <input type="checkbox" :checked="selectedId === row.id" :disabled="blocked"
                    :aria-label="`Выбрать материал ${row.manufacturerName} ${row.formName} ${row.marking}`"
                    class="accent-blue-600" @change="toggle(row, $event)" />
                </td>
                <td>{{ row.material }}</td>
                <td>{{ row.formName }}</td>
                <td>{{ row.typeOfCoating }}</td>
                <td class="text-right whitespace-nowrap">{{ formatMaterialPrice(row.price) }}</td>
              </tr>
              <tr v-if="selectedId === row.id && $slots.appearance" class="bg-gray-50">
                <td :colspan="columns.length"><slot name="appearance" /></td>
              </tr>
            </template>
            <tr v-if="displayedRows.length === 0"><td colspan="5" class="text-center py-4 text-gray-400" role="status">Нет данных</td></tr>
          </template>
        </tbody>
      </table>
    </div>
  </div>
</template>
