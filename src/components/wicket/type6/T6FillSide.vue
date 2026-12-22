<script setup lang="ts">
import { fillingOrientationLabel } from '../../../app/fillingOrientations'
import { fillingSideCountLabel } from '../../../app/fillingSideCounts'
import { fillingMaterialGroupLabel } from '../../../app/fillingMaterialGroups'
import MaterialProvider from '../MaterialProvider.vue'
import { useSingleSideFillingConfirmation } from '../useSingleSideFillingConfirmation'

const emit = defineEmits<{ next: []; back: [] }>()
const { selection, saving, error, invalid, next, validateBeforeLeave, chooseFillingSideCount, chooseMaterialGroup } =
  useSingleSideFillingConfirmation('louver', () => emit('next'))
defineExpose({ validateBeforeLeave })
</script>
<template>
  <div class="flex flex-col gap-4">

    <!-- Заголовок + кнопки -->
    <div class="sticky-header-fill sticky top-0 z-10 pb-2 bg-gray-50 border-b border-gray-200 flex items-center justify-between flex-wrap gap-2">
      <B24Button label="Назад"  color="air-secondary" @click="emit('back')" />
      <span class="text-3xl font-bold flex-1 text-center">Заполнение</span>
      <B24Button label="Далее" :disabled="saving || invalid" color="air-secondary" @click="next" />
    </div>

    <p v-if="error" role="alert" class="text-red-500">{{ error }}</p>
    <MaterialProvider :selection="selection" :saving="saving" default-facade-group="louver" />

    <!-- Группы карточек -->
    <div v-if="selection.fillSide.value !== 0" class="flex flex-col gap-6 mt-4">

      <!-- Сторона заполнения (фиксированно: Одна сторона) -->
      <div>
        <h2 class="text-center text-xl font-semibold mb-3 wicket-field-heading">Сторона заполнения</h2>
        <div class="wicket-choice-group">
          <label class="lock-card block" :class="{ selected: selection.fillSide.value === 1 }">
            <input v-model="selection.fillSide.value" type="radio" name="fillingSideCount" :value="1" class="sr-only" @click="chooseFillingSideCount" />
            <div class="card-content">
              <span class="block text-center text-[14px] font-semibold">{{ fillingSideCountLabel(1) }}</span>
            </div>
          </label>
        </div>
      </div>

      <!-- Материал заполнения (фасад) — фиксированно: Жалюзи -->
      <div>
        <h2 class="text-center text-xl font-semibold mb-3 wicket-field-heading">Материал заполнения (фасад)</h2>
        <div class="wicket-choice-group">
          <label class="lock-card block" :class="{ selected: selection.materialFacadeGlob.value === 'louver' }">
            <input v-model="selection.materialFacadeGlob.value" type="radio" name="materialFacadeGroup" value="louver" class="sr-only" @click="chooseMaterialGroup" />
            <div class="card-content">
              <span class="block text-center text-[14px] font-semibold">{{ fillingMaterialGroupLabel('louver') }}</span>
            </div>
          </label>
        </div>
      </div>

      <div>
        <h2 class="text-center text-xl font-semibold mb-3 wicket-field-heading">Расположение полотна</h2>
        <div class="wicket-choice-group">
          <label class="lock-card block selected">
            <input type="radio" name="fillingOrientation" value="horizontal" class="sr-only" checked disabled />
            <div class="card-content">
              <span class="block text-center text-[14px] font-semibold">{{ fillingOrientationLabel('horizontal') }}</span>
            </div>
          </label>
        </div>
      </div>

    </div>
  </div>
</template>

<style scoped>
.lock-card {
  border: 2px solid #e5e7eb;
  border-radius: 12px;
  overflow: hidden;
  background: #fff;
}

.lock-card.selected {
  border-color: #3b82f6;
  box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.15);
  background: #eff6ff;
}

.card-content {
  padding: 8px 16px;
}
</style>
