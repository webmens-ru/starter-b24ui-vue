<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import MaterialFilterMenu from '../wicket/shared/MaterialFilterMenu.vue'
import MaterialSortHeader from '../wicket/shared/MaterialSortHeader.vue'
import { useMaterialTableSort } from '../wicket/shared/materialTableSort'
import type { ProductRowSummary } from '../../app/api/productRows'
import ProductRowActionsMenu from './ProductRowActionsMenu.vue'
import { formatOrderPrice } from './orderPrice'

type MaterialRow = { productRow: ProductRowSummary; disabled: boolean }
const props = defineProps<{ presentation?: 'wizard'; stageEdits?: boolean; productRowId: number; materials: MaterialRow[] }>()
const search = ref('')
const selectedTypeIds = ref<string[]>([])
const materialTypes = computed(() => {
  const types = new Map<string, string>()
  for (const { productRow } of props.materials) {
    if (productRow.materialTypeId != null && productRow.materialTypeName) {
      types.set(String(productRow.materialTypeId), productRow.materialTypeName)
    }
  }
  return Array.from(types, ([id, name]) => ({ id, name }))
    .sort((left, right) => left.name.localeCompare(right.name, 'ru'))
})
watch(materialTypes, (types) => {
  selectedTypeIds.value = selectedTypeIds.value.filter(id => types.some(type => type.id === id))
})
const columns = [
  { code: 'name', label: 'Материал', value: ({ productRow }: MaterialRow) => productRow.name },
  { code: 'type', label: 'Тип', value: ({ productRow }: MaterialRow) => productRow.materialTypeName },
  { code: 'quantity', label: 'Количество', value: ({ productRow }: MaterialRow) => productRow.quantity },
  { code: 'unitPrice', label: 'Цена за единицу', value: ({ productRow }: MaterialRow) => productRow.isActual ? productRow.finalRetailUnitPrice : null },
  { code: 'total', label: 'Сумма', value: ({ productRow }: MaterialRow) => productRow.isActual ? productRow.retailTotalPrice : null },
]
const { sortedRows, sortColumn, sortDirection, sortBy } = useMaterialTableSort(() => {
  const query = search.value.trim().toLocaleLowerCase('ru')
  return props.materials.filter(({ productRow }) =>
    productRow.name.toLocaleLowerCase('ru').includes(query)
    && (!selectedTypeIds.value.length || selectedTypeIds.value.includes(String(productRow.materialTypeId))),
  )
}, columns, undefined, undefined, 'total')
const displayedRows = computed(() => props.presentation === 'wizard' ? sortedRows.value : props.materials)
const emit = defineEmits<{
  updateQuantity: [material: ProductRowSummary, quantity: number, materialNote?: string]
  delete: [material: ProductRowSummary]
  editing: [active: boolean]
}>()

const editingMaterialId = ref<number | null>(null)
const materialQuantity = ref<number | string>('')
const materialNote = ref('')
const quantityValid = computed(() => Number.isInteger(Number(materialQuantity.value)) && Number(materialQuantity.value) > 0)

watch(editingMaterialId, id => emit('editing', id !== null))
watch(() => props.materials, (rows, previous) => {
  if (props.presentation !== 'wizard' || editingMaterialId.value === null) return
  const current = rows.find(row => row.productRow.id === editingMaterialId.value)?.productRow
  const original = previous.find(row => row.productRow.id === editingMaterialId.value)?.productRow
  if (!current || current.lockVersion !== original?.lockVersion) editingMaterialId.value = null
})

function editMaterial(material: ProductRowSummary): void {
  editingMaterialId.value = material.id
  materialQuantity.value = material.quantity
  materialNote.value = material.materialNote ?? ''
}

function saveMaterialQuantity(material: ProductRowSummary): void {
  const next = Number(materialQuantity.value)
  if (!quantityValid.value) return
  const note = materialNote.value.trim()
  const changed = next !== material.quantity || note !== (material.materialNote ?? '')
  if (props.presentation !== 'wizard' || props.stageEdits || !changed) editingMaterialId.value = null
  if (note !== (material.materialNote ?? '')) emit('updateQuantity', material, next, note)
  else if (next !== material.quantity) emit('updateQuantity', material, next)
}

</script>

<template>
  <div v-if="presentation === 'wizard' && materials.length" class="grid gap-3 p-3 sm:grid-cols-2">
    <input v-model="search" type="search" :disabled="editingMaterialId !== null"
      aria-label="Поиск по названию материала" placeholder="Поиск по названию материала"
      class="h-9 w-full rounded-md border border-gray-300 bg-white px-3" />
    <MaterialFilterMenu class="h-9" v-model="selectedTypeIds" label="Тип" :options="materialTypes" :disabled="editingMaterialId !== null" />
  </div>
  <table :aria-label="`Материалы товарной позиции ${productRowId}`" class="w-full table-fixed text-left [overflow-wrap:anywhere]" :class="presentation === 'wizard' ? 'catalog-table' : 'materials-table text-sm'">
    <colgroup>
      <col :class="presentation === 'wizard' ? 'w-[28%]' : 'w-[40%]'">
      <col v-if="presentation === 'wizard'" class="w-[12%]">
      <col class="w-[12%]">
      <col class="w-[20%]">
      <col class="w-[20%]">
      <col class="w-[8%] min-w-12">
    </colgroup>
    <thead :class="presentation !== 'wizard' && 'bg-gray-50 text-gray-600'">
      <tr>
        <template v-if="presentation === 'wizard'">
          <MaterialSortHeader v-for="column in columns" :key="column.code"
            :code="column.code" :label="column.label"
            :class="{ 'text-right': column.code !== 'name' && column.code !== 'type' }"
            :direction="sortColumn === column.code ? sortDirection : undefined" @sort="sortBy" />
        </template>
        <template v-else>
          <th scope="col" class="px-2 py-2">Материал</th>
          <th scope="col" class="px-2 py-2 text-right">Количество</th>
          <th scope="col" class="px-2 py-2 text-right">Цена за единицу</th>
          <th scope="col" class="px-2 py-2 text-right">Сумма</th>
        </template>
        <th scope="col" class="px-2 py-2 text-right">Действия</th>
      </tr>
    </thead>
    <tbody>
      <tr v-if="$slots.addMaterial">
        <td :colspan="presentation === 'wizard' ? 6 : 5" :class="{ 'material-editor': presentation === 'wizard' }"><slot name="addMaterial" /></td>
      </tr>
      <tr v-if="!displayedRows.length && (materials.length || !$slots.addMaterial)"><td :colspan="presentation === 'wizard' ? 6 : 5" class="px-2 py-3 text-center text-sm text-gray-500">{{ materials.length ? 'Материалы не найдены' : 'Материалы ещё не добавлены.' }}</td></tr>
      <tr
        v-for="{ productRow: material, disabled: materialDisabled } in displayedRows"
        :key="material.id"
        :data-product-row="material.id"
        data-product-row-depth="1"
        class="[overflow-wrap:anywhere]"
        :class="presentation === 'wizard' ? 'catalog-table-hoverable align-middle' : 'border-t border-gray-100 align-top'"
      >
        <td v-if="presentation === 'wizard' && editingMaterialId === material.id" colspan="6" class="material-editor">
          <form class="grid min-w-0 gap-4 py-1" @submit.prevent="saveMaterialQuantity(material)">
            <div class="min-w-0">
              <p class="font-semibold">{{ material.name }}</p>
              <p v-if="material.materialTypeName" class="text-sm text-gray-600">{{ material.materialTypeName }}</p>
            </div>
            <label class="flex flex-col gap-1">
              <span class="wicket-field-heading font-semibold">Количество</span>
              <input v-model.number="materialQuantity" type="number" min="1" step="1" required
                :aria-label="`Количество материала ${material.id}`" :disabled="materialDisabled"
                class="w-full rounded border border-gray-300 bg-white px-3 py-2 text-black" />
            </label>
            <label class="flex flex-col gap-1">
              <span class="wicket-field-heading font-semibold">Примечание</span>
              <textarea v-model="materialNote" rows="1" maxlength="1000" :disabled="materialDisabled"
                placeholder="Укажите особенности материала или его установки"
                class="w-full resize-y rounded border border-gray-300 bg-white px-3 py-2 text-black" />
            </label>
            <div class="flex flex-wrap justify-center gap-2">
              <B24Button label="Сохранить" type="submit" color="air-primary" size="sm" :disabled="materialDisabled || !quantityValid" />
              <B24Button label="Отмена" type="button" color="air-secondary" size="sm" @click="editingMaterialId = null" />
            </div>
          </form>
        </td>
        <template v-else>
          <th scope="row" class="px-2 py-2 font-medium">
            {{ material.name }}<span v-if="presentation !== 'wizard' && material.article" class="text-gray-500"> · {{ material.article }}</span>
            <p v-if="material.materialNote && editingMaterialId !== material.id"
              class="mt-1 whitespace-pre-wrap text-sm font-normal text-gray-700">{{ material.materialNote }}</p>
            <label v-else-if="editingMaterialId === material.id" class="mt-2 block text-sm">
              Примечание
              <textarea v-model="materialNote" rows="1" maxlength="1000" :disabled="materialDisabled"
                placeholder="Особенности материала или установки"
                class="block w-full resize-y rounded border border-gray-300 bg-white px-2 py-1" />
            </label>
          </th>
          <td v-if="presentation === 'wizard'">{{ material.materialTypeName || '—' }}</td>
          <td class="px-2 py-2 text-right tabular-nums">
            <form v-if="editingMaterialId === material.id" class="inline-flex flex-wrap justify-end gap-1" @submit.prevent="saveMaterialQuantity(material)">
              <input
                v-model.number="materialQuantity"
                type="number"
                min="1"
                step="1"
                required
                :aria-label="`Количество материала ${material.id}`"
                :disabled="materialDisabled"
                class="w-16 rounded border border-gray-300 px-2 py-1 text-right"
              >
              <button type="submit" class="text-blue-700" :disabled="materialDisabled">Сохранить</button>
              <button type="button" class="text-gray-600" @click="editingMaterialId = null">Отмена</button>
            </form>
            <template v-else>
              {{ material.quantity }}<span v-if="material.unit?.symbol"> {{ material.unit.symbol }}</span>
            </template>
          </td>
          <td class="px-2 py-2 text-right tabular-nums">
            <template v-if="material.isActual">
              <div>{{ formatOrderPrice(presentation === 'wizard' ? material.finalRetailUnitPrice : material.finalDealerUnitPrice) ?? 'Недоступно' }}</div>
              <div v-if="presentation !== 'wizard' && material.finalRetailUnitPrice !== null" class="text-xs text-gray-500">Розница: {{ formatOrderPrice(material.finalRetailUnitPrice) }}</div>
            </template>
            <span v-else>Требуется расчёт</span>
          </td>
          <td class="px-2 py-2 text-right tabular-nums">
            <template v-if="material.isActual">
              <div>{{ formatOrderPrice(presentation === 'wizard' ? material.retailTotalPrice : material.dealerTotalPrice) ?? 'Недоступно' }}</div>
              <div v-if="presentation !== 'wizard' && material.retailTotalPrice !== null" class="text-xs text-gray-500">Розница: {{ formatOrderPrice(material.retailTotalPrice) }}</div>
            </template>
            <span v-else>Требуется расчёт</span>
          </td>
          <td class="px-2 py-2 text-right">
            <ProductRowActionsMenu
              v-if="material.allowedActions.includes('product_row.change_quantity') || material.allowedActions.includes('product_row.delete')"
              :product-row="{ ...material, allowedActions: material.allowedActions.filter(action => action === 'product_row.delete') }"
              :edit-material-quantity="material.allowedActions.includes('product_row.change_quantity')"
              :disabled="materialDisabled || (presentation === 'wizard' && editingMaterialId !== null)"
              :can-move-up="false"
              :can-move-down="false"
              @edit="editMaterial(material)"
              @delete="emit('delete', material)"
            />
          </td>
        </template>
      </tr>
    </tbody>
  </table>
</template>

<style scoped>
.material-editor { background-color: #edf0f2; }

.catalog-table thead th:first-child { border-top-left-radius: 12px; }
.catalog-table thead th:last-child { border-top-right-radius: 12px; }
.catalog-table tbody th { background: transparent; font-size: inherit; }

@media (max-width: 767px) {
  .materials-table th,
  .materials-table td {
    padding-inline: .25rem;
    font-size: .75rem;
  }

  .materials-table col:last-child {
    width: 3rem;
  }

}
</style>
