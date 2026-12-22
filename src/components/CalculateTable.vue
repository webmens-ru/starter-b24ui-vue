<script setup lang="ts">
import { computed, ref } from 'vue'
import type { CalcBlock } from '../composables/useCalculation'
import { formatMillimeters } from '../app/millimeterPresentation'
import { OPENING_LABELS } from '../app/openingLabels'
import { useCalculation } from '../composables/useCalculation'

const props = withDefaults(defineProps<{ closable?: boolean; blockOrder?: readonly string[] }>(), {
  closable: false,
  blockOrder: () => [],
})
const emit = defineEmits<{ close: [] }>()

const {
  data, number, model, customerLockNote, specialLockConfiguration, customerFillingNote, customerNetNote, netWidthProviderTop, netWidthProviderLower, netWidthProviderSide, specialPostsNote, specialPostsConfiguration,
} = useCalculation()
const isSummaryOpen = ref(false)
type BlockPresentation = { label: string; fields?: Record<string, string> }
const embeddedSchema = document.getElementById('wicket-summary-presentation')?.textContent
const presentation: Record<string, BlockPresentation> = embeddedSchema
  ? JSON.parse(embeddedSchema)
  : { opening: { label: 'Проём', fields: OPENING_LABELS } }
const fillingDimensions = ['width', 'fenceWidth', 'lamellaWidth', 'lamellaLength', 'thickness', 'sheetThickness',
  'louverBottomGap', 'louverTopGap', 'louverGap', 'louverStep', 'louverEdgeStep']
const dimensionFields: Record<string, string[]> = {
  opening: ['width', 'height', 'clearance'],
  frameSubtype: ['upperHeight', 'upperDecorationHeight', 'lowerHeight', 'sideWidth'],
  fillingFacade: fillingDimensions,
  fillingYard: fillingDimensions,
  fenceLayingFacade: ['gapMm'],
  fenceLayingYard: ['gapMm'],
}

function summaryValue(blockCode: string | undefined, param: CalcBlock['params'][number]) {
  const isDimension = blockCode && param.paramCode && dimensionFields[blockCode]?.includes(param.paramCode)
  return isDimension ? formatMillimeters(param.value) : param.value
}

const blocksWithNotes = computed(() => {
  const blocks = data.value.filter(block => block.blockCode !== 'price')
  const hasCustomNet = [netWidthProviderTop.value, netWidthProviderLower.value, netWidthProviderSide.value].includes('customExecutor')
  const notes: Array<{ blockCode: string; blockName: string; param: CalcBlock['params'][number] }> = [
    { blockCode: 'postsOpeningJumper', blockName: 'Столбы / вариант открытия / перемычка', param: { paramCode: 'specialPostsNote', name: specialPostsConfiguration.value ? 'Примечание к особой конфигурации' : 'Примечание', value: specialPostsNote.value.trim() } },
    { blockCode: 'lock', blockName: 'Замок', param: { paramCode: 'customerLockNote', name: specialLockConfiguration.value ? 'Примечание к особой конфигурации замка' : 'Примечание к замку заказчика', value: customerLockNote.value.trim() } },
    { blockCode: 'filling', blockName: 'Заполнение', param: { paramCode: 'customerSidingNote', name: 'Примечание к заполнению заказчика', value: customerFillingNote.value.trim() } },
    { blockCode: 'frameSubtype', blockName: 'Тип щита', param: { paramCode: 'customerNetNote', name: hasCustomNet ? 'Примечание к сетке' : 'Примечание к сетке заказчика', value: (customerNetNote.value ?? '').trim() } },
  ]
  for (const { blockCode, blockName, param } of notes) {
    if (!param.value) continue
    const index = blocks.findIndex(block => block.blockCode === blockCode)
    if (index === -1) blocks.push({ blockCode, blockName, params: [param] })
    else {
      const block = blocks[index]!
      blocks[index] = { ...block, params: [...block.params, param] }
    }
  }
  return blocks
})
const orderedBlocks = computed(() => {
  const blockOrder = embeddedSchema ? Object.keys(presentation) : props.blockOrder
  const ranks = new Map(blockOrder.map((code, index) => [code, index]))
  const rank = (code?: string) => ranks.get(code ?? '') ?? ranks.size
  return [...blocksWithNotes.value]
    .sort((a, b) => rank(a.blockCode) - rank(b.blockCode))
    .map(block => {
      const definition = presentation[block.blockCode ?? '']
      if (!definition) return block
      const labels = new Map(Object.entries(definition.fields ?? {}))
      const ranks = new Map([...labels.keys()].map((code, index) => [code, index]))
      const fieldRank = (code?: string) => ranks.get(code ?? '') ?? ranks.size
      return {
        ...block,
        blockName: definition.label,
        params: [...block.params]
          .sort((a, b) => fieldRank(a.paramCode) - fieldRank(b.paramCode))
          .map(param => ({ ...param, name: labels.get(param.paramCode ?? '') ?? param.name })),
      }
    })
})
</script>

<template>
  <div class="flex flex-col w-full">

    <div class="flex items-center border-b border-gray-200">
      <button
        type="button"
        class="flex flex-1 items-center justify-between px-4 py-3 text-left cursor-pointer"
        aria-controls="calculation-summary-content"
        :aria-expanded="isSummaryOpen"
        data-testid="calculation-summary-toggle"
        @click="isSummaryOpen = !isSummaryOpen"
      >
        <span class="text-xs font-semibold uppercase tracking-wider text-gray-400">Сводка расчёта</span>
        <svg
          class="size-3 shrink-0 text-gray-400 transition-transform duration-200"
          :class="isSummaryOpen ? 'rotate-180' : ''"
          viewBox="0 0 10 6"
          fill="none"
          aria-hidden="true"
        >
          <path d="M1 1L5 5L9 1" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </button>
      <button
        v-if="closable"
        type="button"
        class="mr-3 flex size-5 items-center justify-center rounded text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors cursor-pointer"
        title="Закрыть"
        @click="emit('close')"
      >
        <svg class="size-3.5" viewBox="0 0 10 10" fill="none" aria-hidden="true">
          <path d="M1 1L9 9M9 1L1 9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        </svg>
      </button>
    </div>

    <div
      v-if="isSummaryOpen"
      id="calculation-summary-content"
      class="flex flex-col gap-4 px-[10px] pt-[10px] pb-6"
    >

    <!-- Шапка -->
    <div v-if="number || model" class="text-sm font-semibold text-(--ui-color-text-primary)">
      <div v-if="number">№ {{ number }}</div>
      <div v-if="model" class="text-(--ui-color-text-secondary) font-normal">{{ model }}</div>
    </div>

    <!-- Блоки данных в одной таблице -->
    <B24TableWrapper
      v-if="orderedBlocks.length > 0"
      bordered
      rounded
      zebra
      size="sm"
      class="w-full"
    >
      <table class="w-full">
        <colgroup>
          <col class="w-1/2">
          <col class="w-1/2">
        </colgroup>
        <tbody>
          <template v-for="(block, blockIndex) in orderedBlocks" :key="block.blockCode ?? blockIndex">
            <tr>
              <td colspan="2" class="font-semibold bg-(--ui-color-base-200) px-3 py-1.5">
                {{ block.blockName }}
              </td>
            </tr>
            <tr v-for="(param, paramIndex) in block.params" :key="param.paramCode ?? paramIndex">
              <td class="text-(--ui-color-text-secondary) px-3 py-1.5">{{ param.name }}</td>
              <td class="px-3 py-1.5 whitespace-pre-line [overflow-wrap:anywhere]">{{ summaryValue(block.blockCode, param) }}</td>
            </tr>
          </template>

        </tbody>
      </table>
    </B24TableWrapper>

    <!-- Пустое состояние -->
    <div
      v-if="orderedBlocks.length === 0"
      class="text-sm text-(--ui-color-text-secondary) italic"
    >
      Данные появятся по мере заполнения шагов
    </div>

    </div>
  </div>
</template>
