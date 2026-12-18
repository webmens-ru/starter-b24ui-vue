<script setup lang="ts">
import { fillingSideCountLabel, isFillingSideCount, fillingSideCountOptions } from '../../../app/fillingSideCounts'
import { hasInvalidFillingGroupSelection, fillingMaterialGroupLabel, fillingMaterialGroupOptions } from '../../../app/fillingMaterialGroups'
import { participantRoleLabel } from '../../../app/participantRoles'
import MaterialProvider from '../MaterialProvider.vue'
import { useFillingSideDraft } from '../shared/useFillingSideDraft'
import { acknowledgeGeometryLayingReset, clearedGeometryLaying } from '../geometryFillingReset'
import { computed, onMounted } from 'vue'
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

const fillSideOptions = fillingSideCountOptions()
const materialOptions = computed(() => fillingMaterialGroupOptions(['siding', 'profnastil']))
const isType1 = computed(() => String(calc.modelId.value) === '1')
const materialFacadeOptions = computed(() =>
  isType1.value ? fillingMaterialGroupOptions(['siding']) : materialOptions.value,
)

function onFillSideChange() {
  selection.materialYardGlob.value = selection.fillSide.value === 2
    ? selection.materialYardGlob.value ?? selection.materialFacadeGlob.value
    : null
}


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
      providesMaterial: confirmed.providesMaterial,
      fillingOrientationCode: confirmed.raspolozheniyePolotna,
      fillSide:                confirmed.fillSide,
      materialFacadeGlob:     confirmed.materialFacadeGlob,
      materialYardGlob:       confirmed.materialYardGlob,
      ...(resetFacade ? { manufacturerFacadeId: null, colorFacadeId: null } : {}),
      idFacade:                (resetFacade ? null : calc.idFacade.value || null),
      materialSupplierFacade: (resetFacade ? null : calc.materialSupplierFacade.value || null),
      materialFacade:          (resetFacade ? null : calc.materialFacade.value || null),
      formFacade:              (resetFacade ? null : calc.formFacade.value || null),
      thicknessFacade:         (resetFacade ? null : calc.thicknessFacade.value || null),
      typeOfCoatingFacade:     (resetFacade ? null : calc.typeOfCoatingFacade.value || null),
      colorFacade:             (resetFacade ? null : calc.colorFacade.value || null),
      priceFacade:             null,
      deliveryTimeFacade:     null,
      inStockFacade:          null,
      ...(resetYard ? { manufacturerYardId: null, colorYardId: null } : {}),
      idYard:                  (resetYard ? null : calc.idYard.value || null),
      materialSupplierYard:   (resetYard ? null : calc.materialSupplierYard.value || null),
      materialYard:            (resetYard ? null : calc.materialYard.value || null),
      formYard:                (resetYard ? null : calc.formYard.value || null),
      thicknessYard:           (resetYard ? null : calc.thicknessYard.value || null),
      typeOfCoatingYard:       (resetYard ? null : calc.typeOfCoatingYard.value || null),
      colorYard:               (resetYard ? null : calc.colorYard.value || null),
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
  if (calc.fillSide.value === 2) {
    params.push({ paramCode: 'yardGroup', name: 'Материал заполнения (двор)', value: fillingMaterialGroupLabel(calc.materialYardGlob.value) })
  }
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
    selection.materialFacadeGlob.value ??= 'siding'
    if (isType1.value) selection.materialFacadeGlob.value = 'siding'
    if (selection.fillSide.value === 2) selection.materialYardGlob.value ??= 'siding'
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

    <MaterialProvider :selection="selection" :saving="saving" default-facade-group="siding" />

    <!-- Группы карточек -->
    <div v-if="selection.fillSide.value !== 0" class="flex flex-col gap-6 mt-4">

      <!-- Сторона заполнения -->
      <div>
        <h2 class="text-center text-xl font-semibold mb-3 wicket-field-heading">Сторона заполнения</h2>
        <div class="option-grid wicket-choice-group">
          <label
            v-for="opt in fillSideOptions"
            :key="opt.value"
            class="lock-card"
          >
            <input
              v-model="selection.fillSide.value" :disabled="saving"
              name="fillingSideCount"
              type="radio"
              :value="opt.value"
              class="sr-only"
              @change="onFillSideChange"
            />
            <div class="card-content">
              <span class="block text-[14px] font-semibold text-center">{{ opt.label }}</span>
            </div>
          </label>
        </div>
      </div>

      <!-- Материал заполнения (фасад) -->
      <div>
        <h2 class="text-center text-xl font-semibold mb-3 wicket-field-heading">Материал заполнения (фасад)</h2>
        <div class="option-grid wicket-choice-group">
          <label
            v-for="opt in materialFacadeOptions"
            :key="opt.value"
            class="lock-card"
          >
            <input
              v-model="selection.materialFacadeGlob.value" :disabled="saving"
              type="radio"
              :value="opt.value"
              class="sr-only"
            />
            <div class="card-content">
              <span class="block text-[14px] font-semibold text-center">{{ opt.label }}</span>
            </div>
          </label>
        </div>
      </div>

      <!-- Материал заполнения (двор) — только при "Две стороны" -->
      <div v-if="selection.fillSide.value === 2">
        <h2 class="text-center text-xl font-semibold mb-3 wicket-field-heading">Материал заполнения (двор)</h2>
        <div class="option-grid wicket-choice-group">
          <label
            v-for="opt in materialOptions"
            :key="opt.value"
            class="lock-card"
          >
            <input
              v-model="selection.materialYardGlob.value" :disabled="saving"
              type="radio"
              :value="opt.value"
              class="sr-only"
            />
            <div class="card-content">
              <span class="block text-[14px] font-semibold text-center">{{ opt.label }}</span>
            </div>
          </label>
        </div>
      </div>

    </div>
  </div>
</template>

<style scoped>
.option-grid {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 12px;
  padding: 4px;
}

.lock-card {
  flex: 1 1 220px;
  min-width: 0;
  max-width: 300px;
  cursor: pointer;
  border: 2px solid #e5e7eb;
  border-radius: 12px;
  overflow: hidden;
  background: #fff;
  transition: border-color 0.15s ease, box-shadow 0.15s ease, background 0.15s ease;
}

.option-grid:has(> :nth-child(3):last-child, > :nth-child(4):last-child) > .lock-card {
  max-width: none;
}

.lock-card:hover {
  border-color: #93c5fd;
}

.lock-card:has(input[type="radio"]:checked) {
  border-color: #3b82f6;
  box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.15);
  background: #eff6ff;
}

.card-content {
  padding: 12px;
}
</style>
