<script setup lang="ts">
import { ref } from 'vue'
import T6ZhalyuziStep from './T6ZhalyuziStep.vue'
const emit = defineEmits<{ next: []; back: []; recover: [target: 'material' | 'size'] }>()
const step = ref<InstanceType<typeof T6ZhalyuziStep> | null>(null)
defineExpose({ canRecoverLouverLayout: () => step.value?.canRecoverLouverLayout() ?? false, validateBeforeLeave: (direction?: 'back' | 'forward') => step.value?.validateBeforeLeave(direction) ?? false })
</script>
<template>
  <T6ZhalyuziStep ref="step" stage="layout" @next="emit('next')" @back="emit('back')" @recover="emit('recover', $event)" />
</template>
