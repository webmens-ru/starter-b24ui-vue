<script setup lang="ts">
import { fillingSideCountLabel, isFillingSideCount } from '../../../app/fillingSideCounts'
import { hasInvalidFillingGroupSelection, fillingMaterialGroupLabel } from '../../../app/fillingMaterialGroups'
import { participantRoleLabel } from '../../../app/participantRoles'
import MaterialProvider from '../MaterialProvider.vue'
import { useFillingSideDraft } from '../shared/useFillingSideDraft'
import { acknowledgeGeometryLayingReset, clearedGeometryLaying } from '../geometryFillingReset'
import { onMounted } from 'vue'
import { useCalculation } from '../../../composables/useCalculation'
import { saveWicketData, recalculate } from '../../../app/api/wicket'

const emit = defineEmits<{
  (e: 'next'): void
  (e: 'back'): void
}>()

const calc = useCalculation()
const form = useFillingSideDraft(calc)
const { selection, invalid, saving, saveError } = form
defineExpose({ validateBeforeLeave: (direction?: 'back' | 'forward') =>
  !saving.value && (direction === 'back' || (!invalid.value && !form.hasChanges())),
})



async function save() {
  const confirmed = {
    fillSide: selection.fillSide.value,
    providesMaterial: selection.providesMaterial.value,
    raspolozheniyePolotna: selection.raspolozheniyePolotna.value,
    materialFacadeGlob: selection.materialFacadeGlob.value,
    materialYardGlob: selection.materialYardGlob.value,
    customerFillingNote: selection.customerFillingNote.value,
  }
  const hasFilling = confirmed.fillSide !== 0
  const resetFacade = !hasFilling || calc.materialFacadeGlob.value !== confirmed.materialFacadeGlob
  const resetYard = !hasFilling || confirmed.fillSide !== 2 || calc.materialYardGlob.value !== confirmed.materialYardGlob
  const geometryChanged = hasFilling && calc.raspolozheniyePolotna.value !== confirmed.raspolozheniyePolotna
  const clearLaying = geometryChanged && String(calc.modelId.value) === '3'
  if (hasFilling) {
    await saveWicketData({
      ...calc.getBaseSavePayload(),
      customerSidingNote: confirmed.customerFillingNote.trim() || null,
      ...(clearLaying ? clearedGeometryLaying : {}),
      idFacade: (resetFacade ? null : calc.idFacade.value || null),
      providesMaterial: confirmed.providesMaterial,
      fillingOrientationCode: confirmed.raspolozheniyePolotna,
      fillSide:                confirmed.fillSide,
      materialFacadeGlob:     confirmed.materialFacadeGlob,
      materialYardGlob:       confirmed.materialYardGlob,
      materialSupplierFacade: null,
      formFacade:              null,
      thicknessFacade:         null,
      typeOfCoatingFacade:   null,
      colorFacade:             null,
      priceFacade:             null,
      deliveryTimeFacade:     null,
      inStockFacade:          null,
      materialSupplierYard:   null,
      formYard:                null,
      thicknessYard:           null,
      typeOfCoatingYard:     null,
      colorYard:               null,
      priceYard:               null,
      deliveryTimeYard:       null,
      inStockYard:            null,
    })
  } else {
    await saveWicketData({
      ...calc.getBaseSavePayload(),
      fillingSideCount: 0,
      fillingOrientationCode: confirmed.raspolozheniyePolotna || null,
      providesMaterial: confirmed.providesMaterial,
      customerSidingNote: null,
    })
  }
  if (!hasFilling) calc.clearFilling()
  else {
    if (resetFacade) calc.resetFacadeFilling()
    if (resetYard) calc.resetYardFilling()
  }
  calc.fillSide.value = confirmed.fillSide
  calc.providesMaterial.value = confirmed.providesMaterial
  calc.raspolozheniyePolotna.value = confirmed.raspolozheniyePolotna
  calc.materialFacadeGlob.value = hasFilling ? confirmed.materialFacadeGlob : null
  calc.materialYardGlob.value = hasFilling ? confirmed.materialYardGlob : null
  calc.customerFillingNote.value = hasFilling ? confirmed.customerFillingNote.trim() : ''
  if (geometryChanged) calc.markFillingForRecalculation()
  if (clearLaying) acknowledgeGeometryLayingReset(calc)
  const params = [
    { paramCode: 'fillingProvider', name: 'Материал заполнения', value: participantRoleLabel('provide', calc.providesMaterial.value) },
    { paramCode: 'sideCount', name: 'Сторона заполнения',          value: fillingSideCountLabel(calc.fillSide.value) },
    { paramCode: 'facadeGroup', name: 'Материал заполнения (фасад)', value: fillingMaterialGroupLabel(calc.materialFacadeGlob.value) },
  ]
  calc.updateOrCreateBlock('filling', hasFilling ? params : params.filter(param => param.paramCode === 'sideCount'), 'Заполнение')

  if (calc.priceRetail.value && isFillingSideCount(calc.fillSide.value)
    && !hasInvalidFillingGroupSelection(calc.materialFacadeGlob.value, calc.materialYardGlob.value)) {
    try {
      const result = await recalculate({
        orderId: Number(calc.number.value),
        productRowId: calc.getCurrentProductRowContext().productRowId,
        productType:       calc.productType.value,
        model:              calc.model.value,
        modelId:           calc.modelId.value,
      })
      calc.updatePriceBlock(result.priceDealer, result.priceRetail)
    } catch (e) {
      console.error('Ошибка пересчёта цены:', e)
    }
  }
}

onMounted(() => {
  calc.setActivePage('page2')
  if (selection.fillSide.value === null) selection.fillSide.value = 1
  if (selection.fillSide.value !== 0) {
    selection.fillSide.value = 1
    selection.materialYardGlob.value = null
    selection.materialFacadeGlob.value = 'lamella'
  }
  form.restore()
})

</script>

<template>
  <div class="flex flex-col gap-4">

    <!-- Заголовок + кнопки -->
    <div class="sticky-header-fill sticky top-0 z-10 pb-2 bg-gray-50 border-b border-gray-200 flex items-center justify-between flex-wrap gap-2">
      <B24Button label="Назад" :disabled="saving"  color="air-secondary" @click="emit('back')" />
      <span class="text-3xl font-bold flex-1 text-center">Заполнение</span>
      <B24Button label="Далее" :disabled="saving || invalid" color="air-secondary" @click="form.confirm(save, () => emit('next'))" />
    </div>
    <p v-if="saveError" role="alert" class="text-sm text-red-600">{{ saveError }}</p>

    <MaterialProvider :selection="selection" :saving="saving" default-facade-group="lamella" />

    <!-- Группы карточек -->
    <div v-if="selection.fillSide.value !== 0" class="flex flex-col gap-6 mt-4">

      <div>
        <h2 class="text-center text-xl font-semibold mb-3 wicket-field-heading">Сторона заполнения</h2>
        <p class="fixed-selection wicket-choice-single" data-testid="lamella-side-count">{{ fillingSideCountLabel(1) }}</p>
      </div>
      <div>
        <h2 class="text-center text-xl font-semibold mb-3 wicket-field-heading">Материал заполнения</h2>
        <p class="fixed-selection wicket-choice-single" data-testid="lamella-material">{{ fillingMaterialGroupLabel('lamella') }}</p>
      </div>

    </div>
  </div>
</template>

<style scoped>
.fixed-selection {
  max-width: 300px;
  margin-inline: auto;
  padding: 8px 16px;
  border: 2px solid #3b82f6;
  border-radius: 12px;
  background: #eff6ff;
  text-align: center;
  font-size: 14px;
  font-weight: 600;
}
</style>
