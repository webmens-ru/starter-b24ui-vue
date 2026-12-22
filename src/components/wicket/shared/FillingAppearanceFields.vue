<script setup lang="ts">
import type { Ref } from 'vue'
import ColorSelectMenu from './ColorSelectMenu.vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import {
  getFillingAppearanceOptions,
  type FillingAppearanceOptions,
} from '../../../app/api/wicket'
import { useCalculation } from '../../../composables/useCalculation'
import { hasRequiredFillingColor } from './fillingColorValidation'

type FillingSide = 'facade' | 'yard'
type SelectValue = string | number | null | undefined

const props = withDefaults(defineProps<{
  colorSelection?: { id: Ref<number | string | null>, name: Ref<string>, hex: Ref<string>, image: Ref<string> }
  modelId: string | number
  materialGroup: string
  sidingId?: string | number | null
  fenceId?: string | number | null
  profnastilId?: string | number | null
  side: FillingSide
  showManufacturer?: boolean
  fullWidth?: boolean
  disabled?: boolean
  reconcileColorOnLoad?: boolean
}>(), { showManufacturer: true, disabled: false })

const emit = defineEmits<{
  (event: 'change'): void
}>()

const calc = useCalculation()
const options = ref<FillingAppearanceOptions>({ manufacturers: [], colors: [] })
const loading = ref(false)
const optionsReady = ref(false)
const submitted = ref(false)
let loadVersion = 0

const selectedManufacturerId = computed(() => (
  props.side === 'facade'
    ? calc.manufacturerFacadeId.value ?? undefined
    : calc.manufacturerYardId.value ?? undefined
))

const selectedColorId = computed(() => props.colorSelection ? props.colorSelection.id.value ?? undefined : (
  props.side === 'facade'
    ? calc.colorFacadeId.value ?? undefined
    : calc.colorYardId.value ?? undefined
))

const selectedColorName = computed(() => props.colorSelection ? props.colorSelection.name.value : (
  props.side === 'facade' ? calc.colorFacade.value : calc.colorYard.value
))
const colorValid = computed(() => (
  optionsReady.value
    && options.value.colors.some(item => sameValue(item.id, selectedColorId.value))
    && hasRequiredFillingColor(selectedColorId.value, selectedColorName.value)
))

const manufacturerItems = computed(() => [
  { id: '', label: 'Не выбран' },
  ...options.value.manufacturers.map(item => ({ id: item.id, label: item.name })),
])

const colorItems = computed(() => [
  { id: '', label: 'Не выбран' },
  ...options.value.colors.map(item => ({ id: item.id, label: item.label ?? item.name, hex: item.hex })),
])

function sameValue(left: SelectValue, right: SelectValue): boolean {
  return String(left ?? '') === String(right ?? '')
}

function setManufacturer(
  selected: FillingAppearanceOptions['manufacturers'][number] | undefined,
): boolean {
  if (props.side === 'facade') {
    const changed = !sameValue(calc.manufacturerFacadeId.value, selected?.id)
      || calc.materialSupplierFacade.value !== (selected?.name ?? '')
    calc.manufacturerFacadeId.value = selected?.id ?? null
    calc.materialSupplierFacade.value = selected?.name ?? ''
    return changed
  }

  const changed = !sameValue(calc.manufacturerYardId.value, selected?.id)
    || calc.materialSupplierYard.value !== (selected?.name ?? '')
  calc.manufacturerYardId.value = selected?.id ?? null
  calc.materialSupplierYard.value = selected?.name ?? ''
  return changed
}

function setColor(
  selected: FillingAppearanceOptions['colors'][number] | undefined,
): boolean {
  if (props.colorSelection) {
    const { id, name, hex, image } = props.colorSelection
    const changed = !sameValue(id.value, selected?.id)
      || name.value !== (selected?.name ?? '')
      || hex.value !== (selected?.hex ?? '')
      || image.value !== (selected?.image ?? '')
    id.value = selected?.id ?? null
    name.value = selected?.name ?? ''
    hex.value = selected?.hex ?? ''
    image.value = selected?.image ?? ''
    return changed
  }
  if (props.side === 'facade') {
    const changed = !sameValue(calc.colorFacadeId.value, selected?.id)
      || calc.colorFacade.value !== (selected?.name ?? '')
      || calc.colorFacadeHex.value !== (selected?.hex ?? '')
      || calc.colorFacadeImage.value !== (selected?.image ?? '')
    calc.colorFacadeId.value = selected?.id ?? null
    calc.colorFacade.value = selected?.name ?? ''
    calc.colorFacadeHex.value = selected?.hex ?? ''
    calc.colorFacadeImage.value = selected?.image ?? ''
    return changed
  }

  const changed = !sameValue(calc.colorYardId.value, selected?.id)
    || calc.colorYard.value !== (selected?.name ?? '')
    || calc.colorYardHex.value !== (selected?.hex ?? '')
    || calc.colorYardImage.value !== (selected?.image ?? '')
  calc.colorYardId.value = selected?.id ?? null
  calc.colorYard.value = selected?.name ?? ''
  calc.colorYardHex.value = selected?.hex ?? ''
  calc.colorYardImage.value = selected?.image ?? ''
  return changed
}

function reconcileSelection(): void {
  const manufacturer = options.value.manufacturers.find(item => (
    sameValue(item.id, selectedManufacturerId.value)
  ))
  const color = options.value.colors.find(item => sameValue(item.id, selectedColorId.value))
  const manufacturerChanged = props.showManufacturer === false ? false : setManufacturer(manufacturer)
  const colorChanged = setColor(color)
  if (manufacturerChanged || colorChanged) emit('change')
}

const appearanceContext = computed(() => [props.modelId, props.materialGroup,
  props.materialGroup === 'siding' ? props.sidingId : props.materialGroup === 'profnastil' ? props.profnastilId : props.materialGroup === 'fence' ? props.fenceId : null,
  calc.orderId.value, calc.productRowId.value] as const)

async function loadOptions(materialChanged: boolean): Promise<void> {
  const version = ++loadVersion
  const context = appearanceContext.value
  const current = () => version === loadVersion && context === appearanceContext.value
  loading.value = true
  optionsReady.value = false
  options.value = { manufacturers: [], colors: [] }
  try {
    const materialId = props.materialGroup === 'siding' ? props.sidingId : props.materialGroup === 'fence' ? props.fenceId : props.profnastilId
    const loaded = materialId != null
      ? await getFillingAppearanceOptions(props.modelId, props.materialGroup, materialId)
      : await getFillingAppearanceOptions(props.modelId, props.materialGroup)
    if (!current()) return
    options.value = loaded
    optionsReady.value = true
    if (materialChanged) reconcileSelection()
    else if (props.reconcileColorOnLoad
      && setColor(loaded.colors.find(color => sameValue(color.id, selectedColorId.value)))) emit('change')
  } catch (error) {
    if (!current()) return
    options.value = { manufacturers: [], colors: [] }
    console.warn('Варианты оформления заполнения недоступны:', error)
  } finally {
    if (current()) loading.value = false
  }
}

function onManufacturerChange(value: SelectValue): void {
  if (!optionsReady.value || loading.value) return
  const selected = options.value.manufacturers.find(item => sameValue(item.id, value))
  if (setManufacturer(selected)) emit('change')
}

function onColorChange(value: SelectValue): void {
  if (!optionsReady.value || loading.value) return
  const selected = options.value.colors.find(item => sameValue(item.id, value))
  if (setColor(selected)) emit('change')
}

function validate(): boolean {
  submitted.value = true
  return colorValid.value
}

defineExpose({ validate, colorValid })

watch(
  appearanceContext,
  (context, previous) => {
    const sameProduct = previous !== undefined
      && sameValue(context[3], previous[3])
      && sameValue(context[4], previous[4])
    const materialChanged = sameProduct && (
      !sameValue(context[0], previous[0])
      || context[1] !== previous[1]
      || !sameValue(context[2], previous[2])
    )
    void loadOptions(materialChanged)
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  loadVersion += 1
})
</script>

<template>
  <div class="appearance-fields" :class="{ single: showManufacturer === false, 'full-width': fullWidth }">
    <label v-if="showManufacturer !== false" class="appearance-field">
      <span class="font-semibold wicket-field-heading">Производитель</span>
      <B24SelectMenu
        data-testid="appearance-manufacturer"
        :model-value="selectedManufacturerId"
        value-key="id"
        :items="manufacturerItems"
        placeholder="Не выбран"
        class="w-full"
        :disabled="loading || !optionsReady || disabled"
        @update:model-value="onManufacturerChange"
      />
    </label>

    <label class="appearance-field">
      <span class="font-semibold wicket-field-heading">Цвет</span>
      <ColorSelectMenu
        data-testid="appearance-color"
        :aria-invalid="optionsReady && !loading && !colorValid"
        :model-value="selectedColorId"
        value-key="id"
        :items="colorItems"
        placeholder="Не выбран"
        class="w-full"
        :disabled="loading || !optionsReady || disabled"
        @update:model-value="onColorChange"
      />
      <span
        v-if="(submitted || optionsReady) && !colorValid"
        data-testid="appearance-color-error"
        class="text-sm text-red-600"
      >Выберите цвет</span>
    </label>

    <span v-if="loading" class="text-xs text-gray-400">Загрузка вариантов...</span>
  </div>
</template>

<style scoped>
.appearance-fields {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
  width: 100%;
  padding: 8px 4px;
}

@media (min-width: 768px) {
  .appearance-fields {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.appearance-fields.single { grid-template-columns: minmax(0, 1fr); }
.appearance-fields.single:not(.full-width) { max-width: 600px; }

.appearance-field {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 6px;
}
</style>
