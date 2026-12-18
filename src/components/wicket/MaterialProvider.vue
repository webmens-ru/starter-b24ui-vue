<script setup lang="ts">
import { computed } from 'vue'
import { participantRoleOptions } from '../../app/participantRoles'
import type { FillingMaterialGroup } from '../../app/fillingMaterialGroups'
import { hasInvalidFillingGroupSelection } from '../../app/fillingMaterialGroups'
import { hasInvalidFillingSideCountSelection, isFillingSideCount } from '../../app/fillingSideCounts'
import { useCalculation } from '../../composables/useCalculation'
import type { FillingOrientation } from '../../app/fillingOrientations'
import RaspolozheniyePolotna from './RaspolozheniyePolotna.vue'

const calc = useCalculation()
type FillingSelection = Pick<typeof calc, 'fillSide' | 'providesMaterial' | 'raspolozheniyePolotna'
  | 'materialFacadeGlob' | 'materialYardGlob' | 'customerFillingNote'>
const props = defineProps<{
  selection: FillingSelection
  defaultFacadeGroup: FillingMaterialGroup
  saving?: boolean
}>()
const form = props.selection
const showCustomerFillingNote = computed(() => form.providesMaterial.value === 'customer'
  && isFillingSideCount(form.fillSide.value) && form.fillSide.value !== 0)
const customerFillingNoteMissing = computed(() => showCustomerFillingNote.value && !form.customerFillingNote.value.trim())
const showOrientation = computed(() => String(calc.modelId.value) !== '6' || form.fillSide.value === 0)

function selectOrientation(orientation: FillingOrientation): void {
  form.raspolozheniyePolotna.value = orientation
}

const options = [...participantRoleOptions('provide'), { value: 'none', label: 'Без заполнения' }]
const choice = computed({
  get: () => form.fillSide.value === 0 ? 'none' : form.providesMaterial.value,
  set: (value: string) => {
    if (value !== 'customer') form.customerFillingNote.value = ''
    if (value === 'none') {
      form.fillSide.value = 0
      form.materialFacadeGlob.value = null
      form.materialYardGlob.value = null
    } else if (value === 'manufacturer' || value === 'customer') {
      if (form.fillSide.value === 0) {
        form.raspolozheniyePolotna.value ||= 'vertical'
        form.fillSide.value = 1
        form.materialFacadeGlob.value = props.defaultFacadeGroup
      }
      form.providesMaterial.value = value
    }
  },
})
</script>

<template>
  <RaspolozheniyePolotna v-if="showOrientation" :selected="form.raspolozheniyePolotna.value"
    :saving="saving === true" @select="selectOrientation" />
  <fieldset :disabled="saving" class="min-w-0">
    <legend class="w-full text-center text-xl font-semibold mb-3 wicket-field-heading">Материал заполнения</legend>
    <div class="provider-options flex flex-wrap justify-center gap-3 wicket-choice-group">
      <label v-for="option in options" :key="option.value" class="provider-card">
        <input v-model="choice" name="providesMaterial" type="radio" :value="option.value" class="sr-only" />
        <span class="block p-3 text-[14px] font-semibold text-center">{{ option.label }}</span>
      </label>
    </div>
    <div v-if="showCustomerFillingNote" class="mt-4 space-y-2">
      <label for="customerFillingNote" class="block text-sm font-semibold wicket-field-heading">Примечание</label>
      <textarea
        id="customerFillingNote"
        placeholder="Укажите материал заказчика, его размеры или требования к монтажу"
        v-model="form.customerFillingNote.value"
        required
        :aria-invalid="customerFillingNoteMissing"
        :aria-describedby="customerFillingNoteMissing ? 'customerFillingNoteHint' : undefined"
        rows="5"
        maxlength="1000"
        class="block w-full rounded border border-gray-300 bg-white px-3 py-2"
      />
      <p v-if="customerFillingNoteMissing" id="customerFillingNoteHint" class="text-sm text-red-600">
        Заполните примечание к материалу заказчика
      </p>
    </div>
  </fieldset>
  <p v-if="hasInvalidFillingSideCountSelection(form.fillSide.value)" role="alert" data-side-count-problem class="text-red-500">
    Сохранённое количество сторон некорректно. Выберите количество сторон заново.
  </p>
  <p v-if="form.fillSide.value !== 0 && hasInvalidFillingGroupSelection(form.materialFacadeGlob.value, form.materialYardGlob.value)" role="alert" class="text-red-500">
    Сохранённая группа заполнения некорректна. Выберите материал заполнения заново.
  </p>
</template>

<style scoped>
.provider-card { flex: 1 1 220px; min-width: 0; max-width: 300px; cursor: pointer; border: 2px solid #e5e7eb; border-radius: 12px; background: #fff; }
.provider-options:has(> :nth-child(3):last-child, > :nth-child(4):last-child) > .provider-card { max-width: none; }
.provider-card:hover { border-color: #93c5fd; }
.provider-card:has(input:checked) { border-color: #3b82f6; box-shadow: 0 0 0 3px rgb(59 130 246 / 15%); background: #eff6ff; }
.provider-card:has(input:focus-visible) { outline: 2px solid #2563eb; outline-offset: 3px; }
</style>
