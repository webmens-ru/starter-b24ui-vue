<script setup lang="ts">
import './catalogTable.css'
import { computed, nextTick, ref } from 'vue'
import type { PaintItem } from '../../../app/api/wicket.types'
import MaterialFilterMenu from './MaterialFilterMenu.vue'
import { formatMaterialPrice } from './materialPrice'
const props = defineProps<{ paints: PaintItem[]; paintId: number | null; colorId: number | null; disabled?: boolean }>()
const emit = defineEmits<{ select: [paintId: number, colorId: number] }>()
const typeFilter = ref('all')
const colorFilter = ref<string[]>([])
const colorItems = computed(() => [...new Map(props.paints.flatMap(paint => paint.colors.map(color => [
  String(color.id), { id: String(color.id), name: color.label ?? color.name },
] as const))).values()])
const types = computed(() => [...new Map(props.paints.map(paint => [String(paint.paintTypeId ?? 'none'), { id: String(paint.paintTypeId ?? 'none'), label: paint.paintTypeName ?? 'Без типа' }])).values()])
const typeItems = computed(() => [{ id: 'all', label: 'Все типы' }, ...types.value])
const rows = computed(() => {
  const colorIds = new Set(colorFilter.value)
  return props.paints.flatMap(paint => paint.colors.map(color => ({ paint, color })))
    .filter(({ paint, color }) =>
      (typeFilter.value === 'all' || String(paint.paintTypeId ?? 'none') === typeFilter.value)
      && (colorIds.size === 0 || colorIds.has(String(color.id))))
})
type SortColumn = 'type' | 'color' | 'price'
const sortColumn = ref<SortColumn | null>(null)
const sortDirection = ref<'ascending' | 'descending'>('ascending')
const sortHeaders: { code: SortColumn; label: string; right?: boolean }[] = [
  { code: 'type', label: 'Тип краски' },
  { code: 'color', label: 'Цвет' },
  { code: 'price', label: 'Цена, ₽/м²', right: true },
]
const collator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' })
const sortedRows = computed(() => {
  const column = sortColumn.value
  if (column === null) return rows.value
  const direction = sortDirection.value === 'ascending' ? 1 : -1
  return [...rows.value].sort((left, right) => {
    if (column === 'price') {
      const leftPrice = left.paint.priceM2
      const rightPrice = right.paint.priceM2
      if (leftPrice == null) return rightPrice == null ? 0 : 1
      if (rightPrice == null) return -1
      return (leftPrice - rightPrice) * direction
    }
    const leftText = column === 'type' ? left.paint.paintTypeName ?? 'Без типа' : left.color.label ?? left.color.name
    const rightText = column === 'type' ? right.paint.paintTypeName ?? 'Без типа' : right.color.label ?? right.color.name
    return collator.compare(leftText, rightText) * direction
  })
})
function sortBy(column: SortColumn): void {
  if (props.disabled) return
  sortDirection.value = sortColumn.value === column && sortDirection.value === 'ascending' ? 'descending' : 'ascending'
  sortColumn.value = column
}
function selectCheckbox(event: MouseEvent, paintId: number, colorId: number): void {
  const input = event.currentTarget as HTMLInputElement
  select(paintId, colorId)
  // Native checkbox activation must complete; cancelling it can undo Vue's checked update.
  void nextTick(() => { input.checked = props.paintId === paintId && props.colorId === colorId })
}
function select(paintId: number, colorId: number): void {
  if (!props.disabled) emit('select', paintId, colorId)
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div class="flex flex-col gap-2">
        <span class="font-semibold wicket-field-heading">Цвет</span>
        <MaterialFilterMenu v-model="colorFilter" label="Все цвета" :options="colorItems"
          search-placeholder="Поиск по названию или RAL-коду" :disabled="disabled" />
      </div>
      <label class="flex flex-col gap-2"><span class="font-semibold wicket-field-heading">Тип краски</span>
        <B24SelectMenu v-model="typeFilter" data-testid="paint-type-filter" :items="typeItems" value-key="id" :search-input="{ placeholder: 'Поиск типа краски' }" class="w-full" :disabled="disabled" />
      </label>
    </div>
    <div class="catalog-table-container">
      <table class="catalog-table paint-table">
        <caption class="sr-only">Выбор краски и цвета. Цена материала без работ.</caption>
        <thead><tr>
          <th scope="col" class="text-center w-20">Выбор</th>
          <th v-for="header in sortHeaders" :key="header.code" scope="col" :class="{ 'text-right': header.right }" :aria-sort="sortColumn === header.code ? sortDirection : 'none'">
            <button type="button" class="sort-header font-semibold" :data-paint-sort="header.code" :disabled="disabled" @click="sortBy(header.code)">{{ header.label }} <span aria-hidden="true">{{ sortColumn === header.code ? (sortDirection === 'ascending' ? '↑' : '↓') : '↕' }}</span></button>
          </th>
        </tr></thead>
        <tbody>
          <template v-for="{paint, color} in sortedRows" :key="`${paint.id}:${color.id}`">
            <tr :class="{ selected: paint.id === paintId && color.id === colorId }">
              <td class="text-center"><input type="checkbox" class="size-5 align-middle accent-blue-600 cursor-pointer disabled:cursor-wait" :data-paint-checkbox="`${paint.id}:${color.id}`" :checked="paint.id === paintId && color.id === colorId" :aria-label="`Выбрать ${paint.paintTypeName ?? 'краску'}, ${paint.paintCategoryName}, ${color.label ?? color.name}`" :disabled="disabled" @click="selectCheckbox($event, paint.id, color.id)" /></td>
              <td><div :data-paint-row="`${paint.id}:${color.id}`"><span class="font-semibold">{{ paint.paintTypeName ?? 'Без типа' }}</span><span class="block text-sm text-gray-500">{{ paint.paintCategoryName }}</span></div></td>
              <td><span class="inline-flex items-center gap-2"><span v-if="color.hex" aria-hidden="true" class="inline-block w-5 h-5 shrink-0 rounded border border-gray-300" :style="{ backgroundColor: color.hex }" />{{ color.label ?? color.name }}</span></td>
              <td class="text-right whitespace-nowrap">{{ paint.priceM2 == null ? '—' : formatMaterialPrice(paint.priceM2) }}</td>
            </tr>
            <tr v-if="paint.id === paintId && color.id === colorId && $slots.appearance" class="bg-gray-50">
              <td colspan="4"><slot name="appearance" /></td>
            </tr>
          </template>
        </tbody>
      </table>
      <p v-if="!rows.length" role="status" class="p-4 text-gray-500">Нет красок по выбранным фильтрам.</p>
    </div>
    <p class="text-sm text-gray-500">Цена материала без работ. Выберите краску и цвет флажком.</p>
  </div>
</template>

<style scoped>
.paint-table .sort-header { display: inline-flex; align-items: center; gap: .5rem; cursor: pointer; }
.paint-table .sort-header:disabled { cursor: wait; opacity: .6; }
.paint-table button:focus-visible { outline: 2px solid #2563eb; outline-offset: 4px; border-radius: 2px; }
</style>
