<script setup lang="ts">
import { ref } from 'vue'
import Painting from './Painting.vue'

const emit = defineEmits<{ (event: 'next'): void; (event: 'back'): void }>()
const step = ref<InstanceType<typeof Painting> | null>(null)

function validateBeforeLeave(direction?: 'back' | 'forward'): boolean | Promise<boolean> {
  return step.value?.validateBeforeLeave(direction) ?? false
}

defineExpose({ validateBeforeLeave })
</script>

<template>
  <Painting ref="step" mode="primer" @next="emit('next')" @back="emit('back')" />
</template>
