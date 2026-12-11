<script setup lang="ts">
import '../shared/wicketOptionButton.css'

const props = defineProps<{ testPrefix: string; fillTestId?: string }>()
const showFill = defineModel<boolean>('showFill')
const yard = defineModel<boolean>('yard', { required: true })
const schematic = defineModel<boolean>('schematic', { required: true })
</script>

<template>
  <div class="drawing-controls grid gap-3 text-(--ui-color-text-secondary)">
    <button v-if="showFill !== undefined" type="button" class="wicket-option-button"
      :data-testid="props.fillTestId ?? `${props.testPrefix}-show-fill`"
      :aria-pressed="showFill" @click="showFill = !showFill">
      Показывать заполнение
    </button>
    <fieldset class="min-w-0">
      <legend class="mb-1 text-sm font-semibold">Цвета</legend>
      <div class="grid grid-cols-2 gap-2">
        <button type="button" class="wicket-option-button" :data-testid="`${props.testPrefix}-color-realistic`"
          :aria-pressed="!schematic" @click="schematic = false">Реалистичные</button>
        <button type="button" class="wicket-option-button" :data-testid="`${props.testPrefix}-color-schematic`"
          :aria-pressed="schematic" @click="schematic = true">Схематичные</button>
      </div>
    </fieldset>
    <fieldset class="min-w-0">
      <legend class="mb-1 text-sm font-semibold">Вид</legend>
      <div class="grid grid-cols-2 gap-2">
        <button type="button" class="wicket-option-button" :data-testid="`${props.testPrefix}-view-street`"
          :aria-pressed="!yard" @click="yard = false">С улицы</button>
        <button type="button" class="wicket-option-button" :data-testid="`${props.testPrefix}-view-yard`"
          :aria-pressed="yard" @click="yard = true">Со двора</button>
      </div>
    </fieldset>
  </div>
</template>

<style scoped>
.drawing-controls .wicket-option-button {
  min-width: 0;
  padding: 6px 8px;
  overflow-wrap: anywhere;
}
</style>
