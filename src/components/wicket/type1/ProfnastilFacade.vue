<script setup lang="ts">
import { useWicketDrawingPreview } from '../drawing/wicketDrawingPreview'
import { loadMaterialTable } from '../shared/materialTableSort'
import ColorSelectMenu from '../shared/ColorSelectMenu.vue'
import { ref, reactive, watch, onMounted, onBeforeUnmount, computed } from 'vue'
import { useCalculation } from '../../../composables/useCalculation'
import { parseFillingDrawingDescriptor } from '../../../app/api/fillingDrawingProfiles'
import {
  getProfnastilTable,
  getProfnastilColors,
  saveWicketData,
  recalculate,
  type ProfnastilRow,
  type ProfnastilColorOption,
  type SidingPagination,
} from '../../../app/api/wicket'
import ProfnastilMaterialTable from '../shared/ProfnastilMaterialTable.vue'
import { hasRequiredFillingColor } from '../shared/fillingColorValidation'
import { createStepLeaveAttempt } from '../stepLeaveAttempt'

import { useWicketStepDraft } from '../wicketStepDraft'

const emit = defineEmits<{
  (e: 'next'): void
  (e: 'back'): void
}>()

const calc = useCalculation()

const colorAttempted = ref(false)
const selectionAttempted = ref(false)

const filters = reactive({
  profnastilForm: [] as string[],
  materials: [] as string[],
  typeOfCoating: [] as string[],
})

const rows         = ref<ProfnastilRow[]>([])
const selectedRow  = ref<ProfnastilRow | null>(null)
const tableLoading = ref(false)
let tableRevision = 0
let disposed = false
const catalogContext = computed(() => JSON.stringify([calc.orderId.value, calc.productRowId.value, calc.modelId.value, calc.materialFacadeGlob.value]))
onBeforeUnmount(() => { disposed = true; tableRevision++ })
watch(catalogContext, () => {
  tableRevision++
  rows.value = []
  selectedRow.value = null
  void loadTable()
})
const pagination   = ref<SidingPagination>({ page: 1, pageSize: 100, totalCount: 0, pageCount: 1 })

const colors       = ref<ProfnastilColorOption[]>([])
const colorLoading = ref(false)
const selectedColorId = ref<number | null>(null)
const appearanceSaving = ref(false)
const appearanceSaveFailed = ref(false)
const selectedId = ref<string | null>(null)
const colorSelection = {
  id: ref(calc.colorFacadeId.value),
  name: ref(calc.colorFacade.value),
  hex: ref(calc.colorFacadeHex.value),
  image: ref(calc.colorFacadeImage.value),
}
const draft = useWicketStepDraft(calc.getCurrentProductRowContext(), 'page2_facade_profnastil', {
  selectedId, colorId: colorSelection.id, color: colorSelection.name,
  colorHex: colorSelection.hex, colorImage: colorSelection.image,
})

const selectedColor = computed<ProfnastilColorOption | undefined>(() =>
  colors.value.find((c) => c.id === selectedColorId.value),
)

const colorSelectItems = computed(() =>
  colors.value.map((c) => ({ id: c.id, label: c.label ?? c.name, hex: c.hex })),
)

async function loadTable() {
  const revision = ++tableRevision
  const context = catalogContext.value
  const current = () => !disposed && revision === tableRevision && context === catalogContext.value
  tableLoading.value = true
  try {
    const modelId = calc.modelId.value
    const requestFilters = { ...filters }
    const result = await loadMaterialTable(page => getProfnastilTable(modelId, requestFilters, page), current)
    if (!current()) return
    rows.value        = result.table
    pagination.value  = result.pagination
  } catch (e) {
    if (!current()) return
    console.warn('getProfnastilTable недоступен:', e)
    rows.value = []
  } finally {
    if (current()) tableLoading.value = false
  }
}

let colorRevision = 0
async function loadColors() {
  const revision = ++colorRevision
  const context = catalogContext.value
  const materialId = selectedRow.value?.id
  const current = () => !disposed && revision === colorRevision && context === catalogContext.value && materialId === selectedRow.value?.id
  colors.value = []
  colorLoading.value = true
  try {
    const result = await getProfnastilColors(calc.modelId.value, materialId)
    if (!current()) return
    colors.value = result.colors
    const retained = result.colors.find(color => color.id === selectedColorId.value)
    selectedColorId.value = retained?.id ?? null
    colorSelection.id.value = retained?.id ?? null
    colorSelection.name.value = retained?.name ?? ''
    colorSelection.hex.value = retained?.hex ?? ''
    colorSelection.image.value = retained?.image ?? ''
  } catch (e) {
    if (!current()) return
    console.warn('getProfnastilColors недоступен:', e)
    colors.value = []
  } finally {
    if (current()) colorLoading.value = false
  }
}

function goToPage(page: number) {
  if (page < 1 || page > pagination.value.pageCount) return
  pagination.value.page = page
}

watch(filters, () => {
  loadTable()
}, { deep: true })

function buildSummaryParams() {
  const params: { paramCode?: string; name: string; value: string }[] = [
    { paramCode: 'materialManufacturer', name: 'Производитель материала', value: calc.materialSupplierFacade.value },
    { paramCode: 'material', name: 'Материал',      value: selectedRow.value?.material ?? '' },
    { paramCode: 'sheetThickness', name: 'Толщина листа', value: String(selectedRow.value?.thickness ?? '') },
    { paramCode: 'coating', name: 'Тип покрытия',  value: selectedRow.value?.typeOfCoating ?? '' },
  ]
  if (calc.colorFacade.value) {
    params.push({ paramCode: 'color', name: 'Цвет', value: calc.colorFacade.value })
  }
  return params
}

useWicketDrawingPreview(() => {
  const row = selectedRow.value
  if (!row) return {}
  const descriptor = parseFillingDrawingDescriptor(row.drawingProfile, row.drawingProfileProblem)
  return {
    idFacade: row.id,
    colorFacade: selectedColor.value?.name ?? colorSelection.name.value,
    colorFacadeHex: selectedColor.value ? selectedColor.value.hex ?? '' : colorSelection.hex.value,
    colorFacadeImage: selectedColor.value ? selectedColor.value.image ?? '' : colorSelection.image.value,
    fillingProfileFacade: descriptor.profile,
    fillingProfileFacadeProblem: descriptor.problem,
    coatingFacadeHex: row.coatingHex ?? '',
    coatingFacadeImage: row.coatingImage ?? '',
    reliefFacadeImage: row.reliefImage ?? '',
    reliefFacadeAlongMode: row.reliefAlongMode ?? ('stretch' as const),
    reliefFacadeAcrossMode: row.reliefAcrossMode ?? ('repeat' as const),
  }
})

async function save(row: ProfnastilRow): Promise<boolean> {
  try {
    await saveWicketData({
      ...calc.getBaseSavePayload(),
      idFacade:                row.id,
      materialFacadeGlob:     calc.materialFacadeGlob.value,
      manufacturerFacadeId:   row.manufacturerId ?? null,
      materialSupplierFacade: row.manufacturerName ?? '',
      materialFacade:          row.material,
      thicknessFacade:         String(row.thickness),
      typeOfCoatingFacade:   row.typeOfCoating,
      colorFacadeId:           colorSelection.id.value,
      colorFacade:             colorSelection.name.value,
      colorFacadeHex:          colorSelection.hex.value,
      colorFacadeImage:        colorSelection.image.value,
    })
  } catch (e) {
    console.warn('saveWicketData недоступен:', e)
    return false
  }
  calc.manufacturerFacadeId.value = row.manufacturerId ?? null
  calc.materialSupplierFacade.value = row.manufacturerName ?? ''
  calc.colorFacadeId.value = colorSelection.id.value
  calc.colorFacade.value = colorSelection.name.value
  calc.colorFacadeHex.value = colorSelection.hex.value
  calc.colorFacadeImage.value = colorSelection.image.value
  const descriptor = parseFillingDrawingDescriptor(row.drawingProfile, row.drawingProfileProblem)
  calc.fillingProfileFacade.value = descriptor.profile
  calc.fillingProfileFacadeProblem.value = descriptor.problem
  calc.profileTypeFacadeId.value = row.profileTypeId ?? null
  calc.typeOfCoatingFacadeId.value = row.typeOfCoatingId ?? null
  calc.sidingTypeFacadeId.value = null
  calc.idFacade.value                = row.id
  calc.materialFacade.value          = row.material
  calc.formFacade.value              = row.profnastilFormTitle ?? ''
  calc.thicknessFacade.value         = String(row.thickness)
  calc.typeOfCoatingFacade.value   = row.typeOfCoating
  calc.coatingFacadeHex.value        = row.coatingHex ?? ''
  calc.coatingFacadeImage.value      = row.coatingImage ?? ''
  calc.reliefFacadeImage.value       = row.reliefImage ?? ''
    calc.reliefFacadeAlongMode.value = row.reliefAlongMode ?? 'stretch'
    calc.reliefFacadeAcrossMode.value = row.reliefAcrossMode ?? 'repeat'

  calc.updateOrCreateBlock('fillingFacade', buildSummaryParams(), 'Заполнение (фасад)')

  return true
}

function chooseColor(id: number | null | undefined): void {
  if (colorLoading.value || !colors.value.some(color => color.id === id)) return
  selectedColorId.value = id ?? null
  colorSelection.id.value = selectedColorId.value
  appearanceSaveFailed.value = false

}

async function doRecalculate() {
  if (!calc.priceRetail.value) return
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
    console.error('Ошибка пересчёта:', e)
  }
}

function selectRow(row: ProfnastilRow): void {
  if (appearanceSaving.value || String(selectedRow.value?.id) === String(row.id)) return
  selectedRow.value = row
  selectedId.value = String(row.id)
  appearanceSaveFailed.value = false
}

async function validateStep(): Promise<boolean> {
  if (appearanceSaving.value) return false
  if (!selectedRow.value) {
    selectionAttempted.value = true
    return false
  }
  if (!hasRequiredFillingColor(selectedColorId.value, selectedColor.value?.name ?? '')
    || colorLoading.value || !colors.value.some(color => color.id === selectedColorId.value)) {
    colorAttempted.value = true
    return false
  }
  const color = selectedColor.value!
  colorSelection.id.value = color.id
  colorSelection.name.value = color.name
  colorSelection.hex.value = color.hex ?? ''
  colorSelection.image.value = color.image ?? ''
  const values = draft.snapshot()
  appearanceSaving.value = true
  appearanceSaveFailed.value = false
  try {
    if (!await save(selectedRow.value)) {
      appearanceSaveFailed.value = true
      return false
    }
    draft.confirmed(values)
    await doRecalculate()
    return true
  } finally { appearanceSaving.value = false }
}

const { validateBeforeLeave, next: onContinue } = createStepLeaveAttempt(
  validateStep,
  () => emit('next'),
)

defineExpose({ validateBeforeLeave: (direction?: 'back' | 'forward') =>
  direction === 'back' || (direction === 'forward'
    ? !draft.hasChanges() && !appearanceSaving.value && selectedRow.value !== null
    : validateBeforeLeave()),
})

function restoreFromCalc(): ProfnastilRow | null {
  if (!calc.idFacade.value) return null
  if (calc.colorFacadeId.value) {
    selectedColorId.value = Number(calc.colorFacadeId.value)
  }
  return {
    id:            calc.idFacade.value,
    manufacturerId: calc.manufacturerFacadeId.value === null ? null : Number(calc.manufacturerFacadeId.value),
    manufacturerName: calc.materialSupplierFacade.value,
    drawingProfile: calc.fillingProfileFacade.value,
    drawingProfileProblem: calc.fillingProfileFacadeProblem.value,
    name:          calc.materialFacade.value,
    material:      calc.materialFacade.value,
    thickness:     calc.thicknessFacade.value,
    typeOfCoating: calc.typeOfCoatingFacade.value,
    coatingHex:    calc.coatingFacadeHex.value,
    coatingImage:  calc.coatingFacadeImage.value,
    reliefImage:   calc.reliefFacadeImage.value,
    reliefAlongMode: calc.reliefFacadeAlongMode.value,
    reliefAcrossMode: calc.reliefFacadeAcrossMode.value,
  }
}

watch(() => calc.idFacade.value, (val) => {
  if (!val) return
  const saved = restoreFromCalc()
  if (saved && !selectedRow.value) {
    selectedRow.value = saved
  }
}, { immediate: true })

watch([catalogContext, () => selectedRow.value?.id], () => { void loadColors() })

onMounted(async () => {
  calc.setActivePage('page2_facade_profnastil')
  await loadTable()
  selectedId.value = selectedRow.value ? String(selectedRow.value.id) : null
  draft.restore()
  const restored = rows.value.find(row => String(row.id) === selectedId.value)
  if (restored) selectedRow.value = restored
  selectedColorId.value = colorSelection.id.value == null ? null : Number(colorSelection.id.value)
  await loadColors()
})
</script>

<template>
  <div class="flex flex-col gap-3">


    <div class="sticky-header-fill sticky top-0 z-10 pb-2 bg-gray-50 border-b border-gray-200 flex items-center justify-between flex-wrap gap-2">
      <B24Button label="Назад"  color="air-secondary" @click="emit('back')" />
      <span class="text-3xl font-bold flex-1 text-center">Заполнение (фасад)</span>
      <B24Button
        label="Далее"
        color="air-secondary"
        :disabled="appearanceSaving || !selectedRow || colorLoading || !colors.some(color => color.id === selectedColorId)"
        @click="onContinue"
      />
    </div>

    <p v-if="selectionAttempted && !selectedRow" role="alert" class="text-sm text-red-700">Выберите материал заполнения</p>
    <ProfnastilMaterialTable
      :model-id="calc.modelId.value" :rows="rows" :selected-row="selectedRow"
      :loading="tableLoading" :filters="filters" :pagination="pagination"
      @update:filters="Object.assign(filters, $event)"
      @select="selectRow" @page="goToPage"
    >
      <template #appearance>
        <div class="flex flex-col gap-2">
          <label class="font-semibold wicket-field-heading">Цвет</label>
          <ColorSelectMenu
            :model-value="selectedColorId ?? undefined"
            value-key="id"
            :items="colorSelectItems"
            placeholder="Выберите цвет"
            :disabled="colorLoading"
            class="w-full"
            @update:model-value="chooseColor($event === undefined ? undefined : Number($event))"
          />
          <p v-if="colorAttempted && (!hasRequiredFillingColor(selectedColorId, selectedColor?.name ?? '') || colorLoading || !colors.some(color => color.id === selectedColorId))" role="alert" class="text-sm text-red-700">Выберите цвет</p>
          <span v-if="colorLoading" class="text-xs text-gray-400">Загрузка цветов...</span>
        </div>
      </template>
    </ProfnastilMaterialTable>

    <div
      v-if="appearanceSaveFailed"
      data-testid="appearance-save-error"
      class="flex items-center justify-between gap-3 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800"
    >
      <span>Не удалось сохранить цвет. Повторите попытку.</span>
      <button
        data-testid="appearance-save-retry"
        type="button"
        class="rounded border border-red-400 bg-white px-3 py-1 disabled:opacity-50"
        :disabled="appearanceSaving"
        @click="onContinue"
      >
        Повторить
      </button>
    </div>

  </div>
</template>
