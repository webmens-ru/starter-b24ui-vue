<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'

import { getMaterialTypes, getMaterialItems, getStandaloneMaterialItems, type MaterialItemDto, type MaterialTypeDto } from '../../app/api/wicket'
import type { MaterialParameterSelection, ProductRowInstallationRole } from '../../app/api/productRows'

import ColorSelectMenu from '../wicket/shared/ColorSelectMenu.vue'
import { formatOrderPrice } from './orderPrice'

export interface StandaloneMaterialSubmission {
  materialItemId: number
  quantity: number
  materialNote?: string
  installationRole: ProductRowInstallationRole | null
  customerOwned: boolean
  parameters: MaterialParameterSelection[]
}

const props = defineProps<{ orderId: number, disabled?: boolean, wicketModelId?: number, inline?: boolean, includeMaterialName?: boolean }>()

const emit = defineEmits<{
  submit: [submission: StandaloneMaterialSubmission, materialName?: string]
  close: []
}>()

const types = ref<MaterialTypeDto[]>([])
const items = ref<MaterialItemDto[]>([])
const selectedTypeCode = ref('')
const selectedMaterialItemId = ref<number>()
const parameterValues = ref<Record<number, number | null>>({})
const quantity = ref(1)
const materialNote = ref('')
const customerOwned = ref(false)
const withInstallation = ref(false)
const loadingTypes = ref(false)
const loadingItems = ref(false)
const errorMessage = ref<string | null>(null)
let latestItemsLoad = 0

const installationRoleByType: Record<string, ProductRowInstallationRole> = {
  lock_component: 'lock_component_installation',
  skud: 'skud_installation',
  door_closer: 'door_closer_installation',
  bumper: 'bumper_installation',
}

const activeTypes = computed(() => types.value.filter(type => (
  type as MaterialTypeDto & { isActive?: boolean }
).isActive !== false))

const materialOptions = computed(() => items.value.map(item => ({
  id: item.id,
  label: item.article ? `${item.name} · ${item.article}` : item.name,
  priceLabel: Number.isFinite(item.price) ? formatOrderPrice(item.price) : null,
})))

const selectedItem = computed(() => items.value.find(item => item.id === selectedMaterialItemId.value) ?? null)
const orderParameters = computed(() => selectedItem.value?.orderParameters ?? [])
const visibleParameters = computed(() => orderParameters.value.filter(parameter => parameter.values.length > 0))
const unavailableParameters = computed(() => orderParameters.value.filter(parameter => parameter.required && parameter.values.length === 0))
const parametersValid = computed(() => orderParameters.value.every(parameter => {
  const selectedId = parameterValues.value[parameter.attributeId]
  return selectedId == null ? !parameter.required : parameter.values.some(value => value.id === selectedId)
}))
const installationRole = computed(() => installationRoleByType[selectedTypeCode.value] ?? null)
const canSubmit = computed(() => selectedItem.value !== null
  && parametersValid.value
  && Number.isInteger(quantity.value)
  && quantity.value > 0
  && (!customerOwned.value || (withInstallation.value && installationRole.value !== null)))

async function loadTypes(): Promise<void> {
  loadingTypes.value = true
  errorMessage.value = null
  try {
    types.value = await getMaterialTypes()
  } catch {
    errorMessage.value = 'Не удалось загрузить типы материалов'
  } finally {
    loadingTypes.value = false
  }
}

async function loadItems(typeCode: string): Promise<void> {
  const loadId = ++latestItemsLoad
  items.value = []
  selectedMaterialItemId.value = undefined
  if (typeCode === '') {
    loadingItems.value = false
    return
  }
  loadingItems.value = true
  errorMessage.value = null
  try {
    const loadedItems = props.wicketModelId === undefined
      ? await getStandaloneMaterialItems(typeCode)
      : await getMaterialItems({ typeCode, productType: 'wicket', modelId: props.wicketModelId })
    if (loadId !== latestItemsLoad || selectedTypeCode.value !== typeCode) return
    items.value = loadedItems
  } catch {
    if (loadId === latestItemsLoad && selectedTypeCode.value === typeCode) errorMessage.value = 'Не удалось загрузить материалы'
  } finally {
    if (loadId === latestItemsLoad && selectedTypeCode.value === typeCode) loadingItems.value = false
  }
}

function submit(): void {
  if (props.disabled || !canSubmit.value || !selectedItem.value) return
  const submission: StandaloneMaterialSubmission = {
    materialItemId: selectedItem.value.id,
    quantity: quantity.value,
    ...(materialNote.value.trim() ? { materialNote: materialNote.value.trim() } : {}),
    installationRole: withInstallation.value ? installationRole.value : null,
    customerOwned: customerOwned.value,
    parameters: orderParameters.value.flatMap((parameter): MaterialParameterSelection[] => {
      const valueId = parameterValues.value[parameter.attributeId]
      if (valueId == null) return []
      switch (parameter.dataType) {
        case 'option': return [{ attributeId: parameter.attributeId, optionId: valueId }]
        case 'color': return [{ attributeId: parameter.attributeId, colorId: valueId }]
        case 'coating': return [{ attributeId: parameter.attributeId, coatingId: valueId }]
      }
    }),
  }
  if (props.includeMaterialName) emit('submit', submission, selectedItem.value.name)
  else emit('submit', submission)
}

watch(selectedItem, item => {
  parameterValues.value = Object.fromEntries((item?.orderParameters ?? []).map(parameter => [
    parameter.attributeId, parameter.values.length === 1 ? parameter.values[0]!.id : null,
  ]))
}, { flush: 'sync' })

watch(selectedTypeCode, typeCode => {
  withInstallation.value = false
  void loadItems(typeCode)
})
onMounted(() => { void loadTypes() })
</script>

<template>
  <form @submit.prevent="submit" :role="inline ? undefined : 'dialog'" :aria-modal="inline ? undefined : true" aria-labelledby="add-material-title"
    :class="inline ? '' : 'rounded-xl border border-gray-200 bg-white p-5 shadow-sm'">
    <div class="flex items-start justify-between gap-4">
      <div :class="{ 'sr-only': wicketModelId !== undefined }">
        <h2 id="add-material-title" tabindex="-1" class="text-lg font-semibold text-gray-800">{{ wicketModelId === undefined ? 'Добавить материал' : 'Добавить материал к калитке' }}</h2>
        <p v-if="wicketModelId === undefined" class="mt-1 text-sm text-gray-500">Цены определяются сервером после добавления.</p>
      </div>
      <button v-if="!inline" type="button" class="ml-auto" aria-label="Закрыть добавление материала" :disabled="disabled" @click="emit('close')">×</button>
    </div>
    <p v-if="errorMessage" role="alert" class="mt-3 text-sm text-red-700">{{ errorMessage }}</p>
    <div class="grid gap-3" :class="{ 'mt-4': !inline }">
      <label class="text-sm text-gray-700"><span :class="{ 'text-black': inline }">Тип материала</span>
        <select v-model="selectedTypeCode" aria-label="Тип материала" :disabled="disabled || loadingTypes" class="mt-1 block w-full rounded border border-gray-300 px-3 py-2" :class="{ 'bg-white': inline, 'text-black': inline && !!selectedTypeCode }">
          <option value="">Выберите тип</option>
          <option v-for="type in activeTypes" :key="type.id" :value="type.code">{{ type.name }}</option>
        </select>
      </label>
      <div class="min-w-0 space-y-1">
        <label for="additional-material-select" class="block text-sm" :class="inline ? 'text-black' : 'text-gray-700'">Материал</label>
        <B24SelectMenu
          id="additional-material-select"
          :key="selectedTypeCode"
          v-model="selectedMaterialItemId"
          :items="materialOptions"
          value-key="id"
          aria-label="Материал"
          placeholder="Выберите материал"
          :search-input="{ placeholder: 'Поиск по названию или артикулу' }"
          :content="{ align: 'start' }"
          :b24ui="{
            root: 'w-full',
            base: inline && selectedItem ? 'w-full bg-white text-black' : inline ? 'w-full bg-white' : 'w-full',
            content: 'z-[1100] w-[var(--reka-combobox-trigger-width)]',
            viewport: 'w-full',
          }"
          :loading="loadingItems"
          :disabled="disabled || loadingItems || !selectedTypeCode"
        >
          <template v-if="selectedItem" #default>
            <span class="flex min-w-0 flex-1 items-center justify-between gap-3">
              <span class="truncate">{{ selectedItem.name }}<template v-if="selectedItem.article"> · {{ selectedItem.article }}</template></span>
              <span v-if="Number.isFinite(selectedItem.price)" class="shrink-0 whitespace-nowrap tabular-nums">{{ formatOrderPrice(selectedItem.price) }}</span>
            </span>
          </template>
          <template #item-trailing="{ item }">
            <span v-if="item.priceLabel" class="whitespace-nowrap tabular-nums">{{ item.priceLabel }}</span>
          </template>
          <template #empty>Материалы не найдены</template>
        </B24SelectMenu>
      </div>
      <p v-for="parameter in unavailableParameters" :key="parameter.attributeId" role="alert" class="text-sm text-red-700">
        Для обязательного свойства «{{ parameter.name }}» нет доступных значений. Материал нельзя добавить.
      </p>
      <div v-for="parameter in visibleParameters" :key="parameter.attributeId" class="space-y-1 text-sm text-gray-700">
        <label :for="`material-parameter-${parameter.attributeId}`" class="block" :class="{ 'text-black': inline }">
          {{ parameter.name }}
        </label>
        <ColorSelectMenu
          v-if="parameter.dataType === 'color'"
          :id="`material-parameter-${parameter.attributeId}`"
          :model-value="parameterValues[parameter.attributeId] ?? undefined"
          :items="parameter.required ? parameter.values : [{ id: 0, label: 'Не выбрано' }, ...parameter.values]"
          :data-material-parameter="parameter.attributeId"
          :aria-label="parameter.name"
          :class="{ 'w-full bg-white': inline, 'text-black': inline && !!parameterValues[parameter.attributeId] }"
          :disabled="disabled"
          placeholder="Выберите цвет"
          :search-input="{ placeholder: 'Поиск по цвету' }"
          @update:model-value="parameterValues[parameter.attributeId] = Number($event) || null"
        />
        <select v-else :id="`material-parameter-${parameter.attributeId}`" v-model.number="parameterValues[parameter.attributeId]" :data-material-parameter="parameter.attributeId" :aria-label="parameter.name" :disabled="disabled" class="mt-1 block w-full rounded border border-gray-300 px-3 py-2" :class="{ 'bg-white': inline, 'text-black': inline && !!parameterValues[parameter.attributeId] }">
          <option :value="null">{{ parameter.required ? 'Выберите значение' : 'Не выбрано' }}</option>
          <option v-for="value in parameter.values" :key="value.id" :value="value.id">{{ value.label }}</option>
        </select>
      </div>
      <label class="text-sm text-gray-700"><span :class="{ 'text-black': inline }">Количество</span>
        <input v-model.number="quantity" type="number" min="1" step="1" aria-label="Количество материала" :disabled="disabled" class="mt-1 block rounded border border-gray-300 px-3 py-2" :class="inline ? 'w-full bg-white text-black' : 'w-28'">
      </label>
      <label v-if="wicketModelId !== undefined" class="block text-sm text-gray-700">
        <span :class="{ 'text-black': inline }">Примечание</span>
        <textarea v-model="materialNote" rows="1" maxlength="1000" :disabled="disabled"
          placeholder="Укажите особенности материала или его установки"
          class="mt-1 block w-full resize-y rounded border border-gray-300 bg-white px-3 py-2" :class="{ 'text-black': inline }" />
      </label>
      <label v-if="wicketModelId === undefined" class="flex items-center gap-2 text-sm text-gray-700">
        <input v-model="customerOwned" type="checkbox" aria-label="Материал заказчика" :disabled="disabled">
        Материал заказчика
      </label>
      <label v-if="wicketModelId === undefined && installationRole" class="flex items-center gap-2 text-sm text-gray-700">
        <input v-model="withInstallation" type="checkbox" aria-label="Добавить установку" :disabled="disabled">
        Добавить установку
      </label>
      <div v-if="inline" class="flex flex-wrap justify-center gap-2">
        <B24Button label="Сохранить" type="submit" color="air-primary" size="sm" :disabled="disabled || !canSubmit" />
        <B24Button label="Отмена" type="button" color="air-secondary" size="sm" :disabled="disabled" @click="emit('close')" />
      </div>
      <div v-else class="flex justify-end gap-2">
        <button type="button" class="rounded border border-gray-300 px-4 py-2" :disabled="disabled" @click="emit('close')">Отмена</button>
        <button type="button" class="rounded bg-blue-600 px-4 py-2 font-medium text-white disabled:opacity-40" :aria-label="wicketModelId === undefined ? 'Добавить материал в заказ' : 'Добавить материал к калитке'" :disabled="disabled || !canSubmit" @click="submit">Добавить</button>
      </div>
    </div>
  </form>
</template>
