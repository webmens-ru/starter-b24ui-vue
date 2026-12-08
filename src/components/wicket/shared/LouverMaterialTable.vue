<script setup lang="ts">
import MaterialSortHeader from './MaterialSortHeader.vue'
import { numericMaterialValue, useMaterialTableSort } from './materialTableSort'
import { computed, reactive } from 'vue'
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
  (event: 'deselect'): void
}>()
const filterDefinitions = [
  { key: 'manufacturerId', caption: 'Производитель', nameKey: 'manufacturerName' },
  { key: 'louverFormId', caption: 'Форма', nameKey: 'formName' },
  { key: 'typeOfCoatingId', caption: 'Тип покрытия', nameKey: 'typeOfCoating' },
] as const
const filters = reactive({ manufacturerId: '', louverFormId: '', typeOfCoatingId: '' })
const blocked = computed(() => props.disabled || props.loading)
const filterOptions = computed(() => filterDefinitions.map(filter => {
  const options = new Map<number, string>()
  props.rows.forEach(row => options.set(row[filter.key], row[filter.nameKey]))
  return { ...filter, options: Array.from(options, ([id, label]) => ({ id, label })) }
}))
const visibleRows = computed(() => props.rows.filter(row => filterDefinitions.every(filter =>
  filters[filter.key] === '' || String(row[filter.key]) === filters[filter.key],
)))
function toggle(row: LouverMaterial): void {
  if (blocked.value) return
  if (props.selectedId === row.id) emit('deselect')
  else emit('select', row)
}
function onKeydown(event: KeyboardEvent, row: LouverMaterial): void {
  if (event.target !== event.currentTarget || !['Enter', ' '].includes(event.key)) return
  event.preventDefault()
  toggle(row)
}

const columns = [
  { code: 'selected', label: 'Выбрать', value: (row: LouverMaterial) => props.selectedId === row.id },
  { code: 'formName', label: 'Форма', value: (row: LouverMaterial) => row.formName },
  { code: 'material', label: 'Материал', value: (row: LouverMaterial) => row.material },
  { code: 'typeOfCoating', label: 'Тип покрытия', value: (row: LouverMaterial) => row.typeOfCoating },
  { code: 'price', label: 'Цена за пог. м', value: (row: LouverMaterial) => numericMaterialValue(row.price) },
]
const { sortColumn, sortDirection, sortedRows, sortBy } = useMaterialTableSort(() => visibleRows.value, columns)
const displayedRows = computed(() => {
  const selected = props.rows.find(row => row.id === props.selectedId)
  return selected && !visibleRows.value.includes(selected) ? [selected, ...sortedRows.value] : sortedRows.value
})
</script>

<template>
  <div class="flex flex-col gap-3">
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 w-full bg-gray-50 py-2 px-1 rounded border border-gray-200">
      <label v-for="filter in filterOptions" :key="filter.key" class="flex min-w-0 flex-col gap-1 text-sm">
        <span>{{ filter.caption }}</span>
        <select v-model="filters[filter.key]" :disabled="blocked" class="w-full rounded border border-gray-300 bg-white px-2 py-1 disabled:opacity-50">
          <option value="">Все</option>
          <option v-for="option in filter.options" :key="option.id" :value="String(option.id)">{{ option.label }}</option>
        </select>
      </label>
    </div>
    <div class="catalog-table-container" :aria-busy="loading">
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
                :tabindex="blocked ? -1 : 0" :aria-selected="selectedId === row.id" :aria-disabled="blocked"
                @click="toggle(row)" @keydown="onKeydown($event, row)">
                <td class="text-center">
                  <input type="checkbox" :checked="selectedId === row.id" :disabled="blocked"
                    :aria-label="`Выбрать материал ${row.manufacturerName} ${row.formName} ${row.marking}`"
                    class="accent-blue-600" @click.stop @change="toggle(row)" />
                </td>
                <td>{{ row.formName }}</td>
                <td>{{ row.material }}</td>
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
