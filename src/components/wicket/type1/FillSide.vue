<script setup lang="ts">
import { fillingSideCountLabel, hasInvalidFillingSideCountSelection, isFillingSideCount, fillingSideCountOptions } from '../../../app/fillingSideCounts'
import { hasInvalidFillingGroupSelection, fillingMaterialGroupLabel, fillingMaterialGroupOptions } from '../../../app/fillingMaterialGroups'
import { participantRoleLabel } from '../../../app/participantRoles'
import MaterialProvider from '../MaterialProvider.vue'
import { saveNoFilling } from '../saveNoFilling'
import { computed, onMounted, watch } from 'vue'
import { useCalculation } from '../../../composables/useCalculation'
import { saveWicketData, recalculate } from '../../../app/api/wicket'

const emit = defineEmits<{
  (e: 'next'): void
  (e: 'back'): void
}>()

const calc = useCalculation()
defineExpose({ validateBeforeLeave: (direction?: 'back' | 'forward') =>
  !calc.fillingSaveBlocked.value && (direction === 'back' || !calc.customerFillingNoteMissing.value),
})

const fillSideOptions = fillingSideCountOptions()

const materialOptions = computed(() => fillingMaterialGroupOptions(['siding', 'profnastil']))

/** Калитка тип 1: первая сторона (фасад) — только сайдинг (см. бэкенд Type1). */
const isType1 = computed(() => String(calc.modelId.value) === '1')

const materialFacadeOptions = computed(() =>
  isType1.value ? fillingMaterialGroupOptions(['siding']) : materialOptions.value,
)

function clearFacadeSelection() {
  calc.resetFacadeFilling()
}

function clearYardSelection() {
  calc.resetYardFilling()
}

function onFillSideChange() {
  if (calc.fillSide.value === 1) {
    calc.materialYardGlob.value = null
    clearYardSelection()
  } else if (calc.materialYardGlob.value === null) {
    calc.materialYardGlob.value = calc.materialFacadeGlob.value
    clearYardSelection()
  }
  save()
}

function onMaterialFacadeChange() {
  clearFacadeSelection()
  save()
}

/** Старые расчёты / API могли вернуть профлист на фасаде — для типа 1 недопустимо. */
function coerceType1FacadeToSiding(): void {
  if (!isType1.value || calc.materialFacadeGlob.value !== 'profnastil') {
    return
  }
  calc.materialFacadeGlob.value = 'siding'
  clearFacadeSelection()
  // Двор (вторая сторона) для типа 1 по-прежнему может быть профлистом — не трогаем materialYardGlob.
}

watch(isType1, () => {
  coerceType1FacadeToSiding()
})

function onMaterialYardChange() {
  clearYardSelection()
  save()
}

async function save() {
  if (await saveNoFilling(calc)) return
  const params = [
    { paramCode: 'fillingProvider', name: 'Материал заполнения', value: participantRoleLabel('provide', calc.providesMaterial.value) },
    { paramCode: 'sideCount', name: 'Сторона заполнения',          value: fillingSideCountLabel(calc.fillSide.value) },
    { paramCode: 'facadeGroup', name: 'Материал заполнения (фасад)', value: fillingMaterialGroupLabel(calc.materialFacadeGlob.value) },
  ]
  if (calc.fillSide.value === 2) {
    params.push({ paramCode: 'yardGroup', name: 'Материал заполнения (двор)', value: fillingMaterialGroupLabel(calc.materialYardGlob.value) })
  }
  calc.updateOrCreateBlock('filling', params, 'Заполнение')

  await saveWicketData({
    ...calc.getBaseSavePayload(),
    providesMaterial: calc.providesMaterial.value,
    fillingOrientationCode: calc.raspolozheniyePolotna.value,
    fillSide:                calc.fillSide.value,
    materialFacadeGlob:     calc.materialFacadeGlob.value,
    materialYardGlob:       calc.materialYardGlob.value,
    idFacade:                calc.idFacade.value || null,
    materialSupplierFacade: calc.materialSupplierFacade.value || null,
    materialFacade:          calc.materialFacade.value || null,
    formFacade:              calc.formFacade.value || null,
    thicknessFacade:         calc.thicknessFacade.value || null,
    typeOfCoatingFacade:     calc.typeOfCoatingFacade.value || null,
    colorFacade:             calc.colorFacade.value || null,
    priceFacade:             null,
    deliveryTimeFacade:     null,
    inStockFacade:          null,
    idYard:                  calc.idYard.value || null,
    materialSupplierYard:   calc.materialSupplierYard.value || null,
    materialYard:            calc.materialYard.value || null,
    formYard:                calc.formYard.value || null,
    thicknessYard:           calc.thicknessYard.value || null,
    typeOfCoatingYard:       calc.typeOfCoatingYard.value || null,
    colorYard:               calc.colorYard.value || null,
    priceYard:               null,
    deliveryTimeYard:       null,
    inStockYard:            null,
  })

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

onMounted(async () => {
  calc.setActivePage('page2')
  if (calc.fillSide.value === 0) { calc.clearFilling(); await save(); return }
  if (hasInvalidFillingGroupSelection(calc.materialFacadeGlob.value, calc.materialYardGlob.value)
    || hasInvalidFillingSideCountSelection(calc.fillSide.value)) return
  if (calc.fillSide.value === null) calc.fillSide.value = 1
  if (calc.materialFacadeGlob.value === null) calc.materialFacadeGlob.value = 'siding'
  coerceType1FacadeToSiding()
  await save()
})
</script>

<template>
  <div class="flex flex-col gap-4">

    <!-- Заголовок + кнопки -->
    <div class="sticky-header-fill sticky top-0 z-10 pb-2 bg-gray-50 border-b border-gray-200 flex items-center justify-between flex-wrap gap-2">
      <B24Button label="Назад"  color="air-secondary" @click="emit('back')" />
      <span class="text-3xl font-bold flex-1 text-center">Заполнение</span>
      <B24Button label="Далее" :disabled="calc.fillingSaveBlocked.value || calc.customerFillingNoteMissing.value || hasInvalidFillingGroupSelection(calc.materialFacadeGlob.value, calc.materialYardGlob.value) || hasInvalidFillingSideCountSelection(calc.fillSide.value)" color="air-secondary" @click="emit('next')" />
    </div>

    <MaterialProvider :persist="save" default-facade-group="siding" />

    <!-- Группы карточек -->
    <div v-if="calc.fillSide.value !== 0" class="flex flex-col gap-6 mt-4">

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
              v-model="calc.fillSide.value"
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
              v-model="calc.materialFacadeGlob.value"
              type="radio"
              :value="opt.value"
              class="sr-only"
              @change="onMaterialFacadeChange"
            />
            <div class="card-content">
              <span class="block text-[14px] font-semibold text-center">{{ opt.label }}</span>
            </div>
          </label>
        </div>
      </div>

      <!-- Материал заполнения (двор) — только при "Две стороны" -->
      <div v-if="calc.fillSide.value === 2">
        <h2 class="text-center text-xl font-semibold mb-3 wicket-field-heading">Материал заполнения (двор)</h2>
        <div class="option-grid wicket-choice-group">
          <label
            v-for="opt in materialOptions"
            :key="opt.value"
            class="lock-card"
          >
            <input
              v-model="calc.materialYardGlob.value"
              type="radio"
              :value="opt.value"
              class="sr-only"
              @change="onMaterialYardChange"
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
