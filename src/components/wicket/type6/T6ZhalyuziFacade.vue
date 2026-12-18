<script setup lang="ts">
import { ref } from 'vue'
import T6ZhalyuziStep from './T6ZhalyuziStep.vue'
const emit = defineEmits<{ next: []; back: [] }>()
const step = ref<InstanceType<typeof T6ZhalyuziStep> | null>(null)
defineExpose({ validateBeforeLeave: (direction?: 'back' | 'forward') => step.value?.validateBeforeLeave(direction) ?? false })
</script>
<template>
  <T6ZhalyuziStep ref="step" stage="material" @next="emit('next')" @back="emit('back')" />
</template>
