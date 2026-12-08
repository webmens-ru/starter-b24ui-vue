<script setup lang="ts">
import { ref } from 'vue'
import Pen from './Pen.vue'

const emit = defineEmits<{ next: []; back: [] }>()
const step = ref<InstanceType<typeof Pen> | null>(null)

defineExpose({
  validateBeforeLeave: (direction?: 'back' | 'forward') =>
    step.value?.validateBeforeLeave(direction) ?? false,
})
</script>

<template>
  <Pen ref="step" configuration @next="emit('next')" @back="emit('back')" />
</template>
