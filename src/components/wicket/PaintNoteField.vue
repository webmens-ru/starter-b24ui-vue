<script setup lang="ts">
const note = defineModel<string>({ required: true })
defineProps<{ disabled: boolean; required: boolean; submitted: boolean }>()
defineEmits<{ change: [] }>()
</script>

<template>
  <label class="flex flex-col gap-2">
    <span class="font-semibold">Комментарий к окраске <span v-if="required" class="text-red-600">*</span><span v-else>(необязательно)</span></span>
    <textarea v-model="note" class="w-full px-3 py-2 border rounded border-gray-300 bg-white"
      :disabled="disabled" :required="required" :aria-invalid="submitted && required && !note.trim()"
      :placeholder="required ? 'Укажите цвет, образец или требования к окраске' : 'При необходимости опишите предоставленную краску'"
      maxlength="1000" rows="2" @change="$emit('change')" />
    <span v-if="submitted && required && !note.trim()" role="alert">Укажите требования к индивидуальной окраске</span>
  </label>
</template>
