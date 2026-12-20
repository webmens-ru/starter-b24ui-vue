<script setup lang="ts">
import { computed } from 'vue'
import ColorSwatch from './ColorSwatch.vue'
import { colorMenuUi, validColorHex } from './colorMenuPresentation'

defineOptions({ inheritAttrs: false })
interface ColorItem { id: string | number; label: string; hex?: string | null; disabled?: boolean }
const props = defineProps<{ modelValue?: string | number; items: ColorItem[] }>()
const emit = defineEmits<{ 'update:modelValue': [value: string | number | undefined] }>()
const selectedHex = computed(() => validColorHex(props.items.find(item => String(item.id) === String(props.modelValue))?.hex))
</script>

<template>
  <B24SelectMenu
    v-bind="$attrs"
    :model-value="modelValue"
    :items="items"
    value-key="id"
    :b24ui="{ ...colorMenuUi, root: 'w-full min-w-0', base: selectedHex ? 'ps-10' : undefined }"
    :content="{ align: 'start' }"
    class="w-full"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <template v-if="selectedHex" #leading>
      <ColorSwatch :hex="selectedHex" />
    </template>
    <template #item-leading="{ item }">
      <ColorSwatch :hex="item.hex" />
    </template>
  </B24SelectMenu>
</template>
