<script setup lang="ts">
defineProps<{ color: string; columns: number }>()
</script>

<template>
  <tr class="bg-gray-50">
    <td :colspan="columns" class="border border-gray-300 px-2 py-2">
      <label class="flex flex-col gap-1">
        <span class="font-semibold wicket-field-heading">Цвет</span>
        <input :value="color" readonly class="w-full rounded-md border border-gray-300 bg-white px-3 py-2">
      </label>
    </td>
  </tr>
</template>
