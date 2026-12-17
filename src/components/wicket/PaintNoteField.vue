<script setup lang="ts">
import { computed, useId } from 'vue'

const note = defineModel<string>({ required: true })
const props = defineProps<{ disabled: boolean; required: boolean; submitted: boolean; customerSupplied?: boolean }>()
defineEmits<{ change: [] }>()
const invalid = computed(() => props.submitted && props.required && !note.value.trim())
const errorId = useId()
</script>

<template>
  <label class="flex flex-col gap-2">
    <span class="font-semibold wicket-field-heading">{{ customerSupplied ? 'Примечание' : 'Комментарий к окраске' }} <span v-if="!required">(необязательно)</span></span>
    <textarea v-model="note" class="w-full px-3 py-2 border rounded border-gray-300 bg-white"
      :disabled="disabled" :required="required" :aria-invalid="required && !note.trim()" :aria-describedby="invalid ? errorId : undefined"
      :placeholder="customerSupplied ? 'Укажите название, цвет или особенности краски заказчика' : required ? 'Укажите цвет, образец или требования к окраске' : 'При необходимости опишите предоставленную краску'"
      maxlength="1000" rows="2" @change="$emit('change')" />
    <span v-if="invalid" :id="errorId" role="alert" class="text-sm text-red-600">
      {{ customerSupplied ? 'Заполните примечание к краске заказчика.' : 'Укажите требования к индивидуальной окраске.' }}
    </span>
  </label>
</template>
