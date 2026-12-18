<script setup lang="ts">
import { useWicketDrawingPreview } from '../drawing/wicketDrawingPreview'
import { loadMaterialTable } from '../shared/materialTableSort'
import { ref, reactive, watch, onMounted, onBeforeUnmount, computed } from 'vue'
import { useCalculation } from '../../../composables/useCalculation'
import { parseFillingDrawingDescriptor } from '../../../app/api/fillingDrawingProfiles'
import {
  getProfnastilTable,
  saveWicketData,
  recalculate,
  type ProfnastilRow,
  type SidingPagination,
} from '../../../app/api/wicket'
import ProfnastilMaterialTable from '../shared/ProfnastilMaterialTable.vue'
import FillingAppearanceFields from '../shared/FillingAppearanceFields.vue'
import { createStepLeaveAttempt } from '../stepLeaveAttempt'

import { useWicketStepDraft } from '../wicketStepDraft'

const emit = defineEmits<{
  (e: 'next'): void
  (e: 'back'): void
}>()

const calc = useCalculation()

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
const catalogContext = computed(() => JSON.stringify([calc.orderId.value, calc.productRowId.value, calc.modelId.value, calc.materialYardGlob.value]))
onBeforeUnmount(() => { disposed = true; tableRevision++ })
watch(catalogContext, () => {
  tableRevision++
  rows.value = []
  selectedRow.value = null
  void loadTable()
})
const pagination   = ref<SidingPagination>({ page: 1, pageSize: 100, totalCount: 0, pageCount: 1 })
const appearanceFields = ref<{ validate: () => boolean; colorValid: boolean } | null>(null)
const appearanceSaving = ref(false)
const appearanceSaveFailed = ref(false)
const selectedId = ref<string | null>(null)
const colorSelection = {
  id: ref(calc.colorYardId.value),
  name: ref(calc.colorYard.value),
  hex: ref(calc.colorYardHex.value),
  image: ref(calc.colorYardImage.value),
}
const draft = useWicketStepDraft(calc.getCurrentProductRowContext(), 'page2_yard_profnastil', {
  selectedId, colorId: colorSelection.id, color: colorSelection.name,
  colorHex: colorSelection.hex, colorImage: colorSelection.image,
})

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

function goToPage(page: number) {
  if (page < 1 || page > pagination.value.pageCount) return
  pagination.value.page = page
}

watch(filters, () => {
  loadTable()
}, { deep: true })

function buildSummaryParams() {
  const params: { paramCode?: string; name: string; value: string }[] = [
    { paramCode: 'materialManufacturer', name: 'Производитель материала', value: calc.materialSupplierYard.value },
    { paramCode: 'material', name: 'Материал',      value: selectedRow.value?.material ?? '' },
    { paramCode: 'sheetThickness', name: 'Толщина листа', value: String(selectedRow.value?.thickness ?? '') },
    { paramCode: 'coating', name: 'Тип покрытия',  value: selectedRow.value?.typeOfCoating ?? '' },
  ]
  if (calc.colorYard.value) {
    params.push({ paramCode: 'color', name: 'Цвет', value: calc.colorYard.value })
  }
  return params
}

useWicketDrawingPreview(() => {
  const row = selectedRow.value
  if (!row) return {}
  const descriptor = parseFillingDrawingDescriptor(row.drawingProfile, row.drawingProfileProblem)
  return {
    idYard: row.id,
    colorYardHex: colorSelection.hex.value,
    colorYardImage: colorSelection.image.value,
    fillingProfileYard: descriptor.profile,
    fillingProfileYardProblem: descriptor.problem,
    coatingYardHex: row.coatingHex ?? '',
    coatingYardImage: row.coatingImage ?? '',
    reliefYardImage: row.reliefImage ?? '',
    reliefYardAlongMode: row.reliefAlongMode ?? ('stretch' as const),
    reliefYardAcrossMode: row.reliefAcrossMode ?? ('repeat' as const),
  }
})

async function save(row: ProfnastilRow): Promise<boolean> {
  try {
    await saveWicketData({
      ...calc.getBaseSavePayload(),
      idYard:                  row.id,
      manufacturerYardId:     row.manufacturerId ?? null,
      materialYardGlob:       calc.materialYardGlob.value ?? calc.materialFacadeGlob.value,
      materialSupplierYard:   row.manufacturerName ?? '',
      materialYard:             row.material,
      thicknessYard:           String(row.thickness),
      typeOfCoatingYard:     row.typeOfCoating,
      colorYardId:             colorSelection.id.value,
      colorYard:               colorSelection.name.value,
      colorYardHex:            colorSelection.hex.value,
      colorYardImage:          colorSelection.image.value,
    })
  } catch (e) {
    console.warn('saveWicketData недоступен:', e)
    return false
  }
  calc.manufacturerYardId.value = row.manufacturerId ?? null
  calc.materialSupplierYard.value = row.manufacturerName ?? ''
  calc.colorYardId.value = colorSelection.id.value
  calc.colorYard.value = colorSelection.name.value
  calc.colorYardHex.value = colorSelection.hex.value
  calc.colorYardImage.value = colorSelection.image.value
  const descriptor = parseFillingDrawingDescriptor(row.drawingProfile, row.drawingProfileProblem)
  calc.fillingProfileYard.value = descriptor.profile
  calc.fillingProfileYardProblem.value = descriptor.problem
  calc.profileTypeYardId.value = row.profileTypeId ?? null
  calc.typeOfCoatingYardId.value = row.typeOfCoatingId ?? null
  calc.sidingTypeYardId.value = null
  calc.idYard.value                = row.id
  calc.materialYard.value          = row.material
  calc.formYard.value              = row.profnastilFormTitle ?? ''
  calc.thicknessYard.value         = String(row.thickness)
  calc.typeOfCoatingYard.value   = row.typeOfCoating
  calc.coatingYardHex.value        = row.coatingHex ?? ''
  calc.coatingYardImage.value      = row.coatingImage ?? ''
  calc.reliefYardImage.value       = row.reliefImage ?? ''
    calc.reliefYardAlongMode.value = row.reliefAlongMode ?? 'stretch'
    calc.reliefYardAcrossMode.value = row.reliefAcrossMode ?? 'repeat'

  calc.updateOrCreateBlock('fillingYard', buildSummaryParams(), 'Заполнение (двор)')

  return true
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
  colorSelection.id.value = null
  colorSelection.name.value = ''
  colorSelection.hex.value = ''
  colorSelection.image.value = ''
}

async function validateStep(): Promise<boolean> {
  if (appearanceSaving.value) return false
  if (!selectedRow.value) {
    selectionAttempted.value = true
    return false
  }
  if (!(appearanceFields.value?.validate() ?? false)) return false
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
  if (!calc.idYard.value) return null
  return {
    id:            calc.idYard.value,
    manufacturerId: calc.manufacturerYardId.value === null ? null : Number(calc.manufacturerYardId.value),
    manufacturerName: calc.materialSupplierYard.value,
    drawingProfile: calc.fillingProfileYard.value,
    drawingProfileProblem: calc.fillingProfileYardProblem.value,
    name:          calc.materialYard.value,
    material:      calc.materialYard.value,
    thickness:     calc.thicknessYard.value,
    typeOfCoating: calc.typeOfCoatingYard.value,
    coatingHex:    calc.coatingYardHex.value,
    coatingImage:  calc.coatingYardImage.value,
    reliefImage:   calc.reliefYardImage.value,
    reliefAlongMode: calc.reliefYardAlongMode.value,
    reliefAcrossMode: calc.reliefYardAcrossMode.value,
  }
}

watch(() => calc.idYard.value, (val) => {
  if (!val) return
  const saved = restoreFromCalc()
  if (saved && !selectedRow.value) {
    selectedRow.value = saved
  }
}, { immediate: true })

onMounted(async () => {
  const page = calc.materialYardGlob.value === 'profnastil'
    ? 'page2_yard_profnastil'
    : 'page2_yard_siding'
  calc.setActivePage(page)
  await loadTable()
  selectedId.value = selectedRow.value ? String(selectedRow.value.id) : null
  draft.restore()
  const restored = rows.value.find(row => String(row.id) === selectedId.value)
  if (restored) selectedRow.value = restored
})
</script>

<template>
  <div class="flex flex-col gap-3">


    <div class="sticky-header-fill sticky top-0 z-10 pb-2 bg-gray-50 border-b border-gray-200 flex items-center justify-between flex-wrap gap-2">
      <B24Button label="Назад"  color="air-secondary" @click="emit('back')" />
      <span class="text-3xl font-bold flex-1 text-center">Заполнение (двор)</span>
      <B24Button
        label="Далее"
        color="air-secondary"
        :disabled="appearanceSaving || !selectedRow || !appearanceFields?.colorValid"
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
        <FillingAppearanceFields
          v-if="selectedRow" ref="appearanceFields" full-width :model-id="calc.modelId.value"
          :profnastil-id="selectedRow.id" :show-manufacturer="false" material-group="profnastil" side="yard" :color-selection="colorSelection"
                  :disabled="appearanceSaving"
        />
      </template>
    </ProfnastilMaterialTable>

    <div
      v-if="appearanceSaveFailed"
      data-testid="appearance-save-error"
      class="flex items-center justify-between gap-3 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800"
    >
      <span>Не удалось сохранить оформление. Повторите попытку.</span>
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
