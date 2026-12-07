<script setup lang="ts">
defineProps<{
  code: string
  label: string
  direction?: 'ascending' | 'descending'
  disabled?: boolean
}>()
defineEmits<{ sort: [code: string] }>()
</script>

<template>
  <th scope="col" :aria-sort="direction">
    <button type="button" class="inline-flex items-center gap-1 font-semibold cursor-pointer"
      :data-material-sort="code" :disabled="disabled" @click="$emit('sort', code)">
      {{ label }}
      <span aria-hidden="true">{{ direction ? (direction === 'ascending' ? '↑' : '↓') : '↕' }}</span>
    </button>
  </th>
</template>
