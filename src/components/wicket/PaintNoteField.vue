<script setup lang="ts">
const note = defineModel<string>({ required: true })
defineProps<{ disabled: boolean; required: boolean; submitted: boolean; customerSupplied?: boolean }>()
defineEmits<{ change: [] }>()
</script>

<template>
  <label class="flex flex-col gap-2">
    <span class="font-semibold">{{ customerSupplied ? 'Примечание' : 'Комментарий к окраске' }} <span v-if="!required">(необязательно)</span></span>
    <textarea v-model="note" class="w-full px-3 py-2 border rounded border-gray-300 bg-white"
      :disabled="disabled" :required="required" :aria-invalid="submitted && required && !note.trim()"
      :placeholder="customerSupplied ? 'Укажите название, цвет или особенности краски заказчика' : required ? 'Укажите цвет, образец или требования к окраске' : 'При необходимости опишите предоставленную краску'"
      maxlength="1000" rows="2" @change="$emit('change')" />
  </label>
</template>
