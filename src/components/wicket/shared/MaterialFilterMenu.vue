<script setup lang="ts">
import { formatMaterialThickness, formatMillimeters } from '../../../app/millimeterPresentation'
import { ref } from 'vue'
import { getFilterOptions, type FilterOptionItem } from '../../../app/api/wicket'

const props = defineProps<{
  label: string
  searchPlaceholder?: string
  url?: string
  dataKey?: string
  options?: FilterOptionItem[]
  disabled?: boolean
  modelValue: string[]
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string[]]
}>()

const options = ref<FilterOptionItem[]>([])
const loading = ref(false)
const loaded = ref(false)
const loadFailed = ref(false)

async function loadOptions(open: boolean) {
  if (!open || loaded.value || loading.value || props.options || !props.url || !props.dataKey) return

  loading.value = true
  loadFailed.value = false
  try {
    const data = await getFilterOptions(props.url, props.dataKey)
    const displayValue = props.dataKey === 'width' ? formatMillimeters
      : props.dataKey === 'thickness' ? formatMaterialThickness : null
    options.value = (data[props.dataKey] ?? []).map(({ id, name }) => ({
      id: String(id),
      name: displayValue ? displayValue(id) : String(name ?? ''),
    }))
    loaded.value = true
  } catch {
    loadFailed.value = true
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <B24SelectMenu
    class="w-full"
    :b24ui="{
      root: 'flex-1 min-w-48',
      base: 'w-full',
      content: 'z-[1100] w-[var(--reka-combobox-trigger-width)]',
      viewport: 'w-full',
    }"
    :content="{ align: 'start' }"
    :aria-label="label"
    :items="props.options ?? options"
    :disabled="disabled"
    :model-value="modelValue"
    :search-input="{ placeholder: searchPlaceholder ?? 'Поиск' }"
    :loading="loading"
    value-key="id"
    label-key="name"
    multiple
    @update:open="loadOptions"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <span class="truncate">{{ label }}<template v-if="modelValue.length"> · {{ modelValue.length }}</template></span>
    <template #content-top>
      <button
        v-if="modelValue.length"
        type="button"
        data-testid="filter-reset"
        class="w-full px-3 py-2 text-left text-sm text-blue-600 hover:bg-gray-50"
        @click="emit('update:modelValue', [])"
      >
        Сбросить фильтр
      </button>
    </template>
    <template #empty>
      <span v-if="loading">Загрузка…</span>
      <button v-else-if="loadFailed" type="button" class="text-blue-600" @click="loadOptions(true)">
        Повторить загрузку
      </button>
      <span v-else>Ничего не найдено</span>
    </template>
  </B24SelectMenu>
</template>
