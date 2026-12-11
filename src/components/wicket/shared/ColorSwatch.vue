<script setup lang="ts">
import { computed } from 'vue'
import { validColorHex } from './colorMenuPresentation'

const props = defineProps<{ hex?: string | null }>()
const color = computed(() => validColorHex(props.hex))
</script>

<template>
  <span v-if="color" data-color-swatch aria-hidden="true"
    class="inline-block size-4 shrink-0 border border-black/20"
    :style="{ backgroundColor: color, borderRadius: '50%', width: '14px', height: '14px' }" />
</template>
