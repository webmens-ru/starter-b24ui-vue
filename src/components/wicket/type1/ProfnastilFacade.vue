<script setup lang="ts">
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
import {
  createFillingAppearanceSaveCoordinator,
  restoreFillingAppearance,
} from '../shared/fillingAppearanceState'
import { createStepLeaveAttempt } from '../stepLeaveAttempt'

const emit = defineEmits<{
  (e: 'next'): void
  (e: 'back'): void
}>()

const calc = useCalculation()

const showModal  = ref(false)
const modalTitle = ref('Внимание')
const modalMsg   = ref('')

function openModal(msg: string, title = 'Внимание') {
  modalTitle.value = title
  modalMsg.value   = msg
  showModal.value  = true
}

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
const appearanceSave = createFillingAppearanceSaveCoordinator(calc, 'facade')
const appearanceSaving = appearanceSave.saving
const appearanceSaveFailed = appearanceSave.failed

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

function clearColor() {
  selectedColorId.value = null
  calc.colorFacadeId.value    = null
  calc.colorFacade.value      = ''
  calc.colorFacadeHex.value   = ''
  calc.colorFacadeImage.value = ''
}

function applySelectedColor() {
  const color = selectedColor.value
  if (color) {
    calc.colorFacadeId.value    = color.id
    calc.colorFacade.value      = color.name
    calc.colorFacadeHex.value   = color.hex ?? ''
    calc.colorFacadeImage.value = color.image ?? ''
  } else {
    calc.colorFacadeId.value    = null
    calc.colorFacade.value      = ''
    calc.colorFacadeHex.value   = ''
    calc.colorFacadeImage.value = ''
  }
}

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

async function save(row: ProfnastilRow): Promise<boolean> {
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

  try {
    await saveWicketData({
      ...calc.getBaseSavePayload(),
      idFacade:                row.id,
      materialFacadeGlob:     calc.materialFacadeGlob.value,
      manufacturerFacadeId:   calc.manufacturerFacadeId.value,
      materialSupplierFacade: calc.materialSupplierFacade.value,
      materialFacade:          row.material,
      thicknessFacade:         String(row.thickness),
      typeOfCoatingFacade:   row.typeOfCoating,
      colorFacadeId:           calc.colorFacadeId.value,
      colorFacade:             calc.colorFacade.value,
      colorFacadeHex:          calc.colorFacadeHex.value,
      colorFacadeImage:        calc.colorFacadeImage.value,
    })
    return true
  } catch (e) {
    console.warn('saveWicketData недоступен:', e)
    return false
  }
}

function chooseColor(id: number | null | undefined): void {
  if (colorLoading.value || !colors.value.some(color => color.id === id)) return
  selectedColorId.value = id ?? null
  void saveColor()
}

async function saveColor() {
  if (!selectedRow.value || colorLoading.value || !selectedColor.value) return
  applySelectedColor()
  const attempt = appearanceSave.beginSave()
  calc.updateOrCreateBlock('fillingFacade', buildSummaryParams(), 'Заполнение (фасад)')

  try {
    await saveWicketData({
      ...calc.getBaseSavePayload(),
      idFacade:                calc.idFacade.value || null,
      materialFacadeGlob:     calc.materialFacadeGlob.value,
      manufacturerFacadeId:   calc.manufacturerFacadeId.value,
      materialSupplierFacade: calc.materialSupplierFacade.value,
      materialFacade:          calc.materialFacade.value,
      thicknessFacade:         calc.thicknessFacade.value,
      typeOfCoatingFacade:   calc.typeOfCoatingFacade.value,
      colorFacadeId:           calc.colorFacadeId.value,
      colorFacade:             calc.colorFacade.value,
      colorFacadeHex:          calc.colorFacadeHex.value,
      colorFacadeImage:        calc.colorFacadeImage.value,
    })
    appearanceSave.recordSuccess(attempt)
  } catch (e) {
    console.warn('saveWicketData (цвет) недоступен:', e)
    if (appearanceSave.recordFailure(attempt)) {
      selectedColorId.value = calc.colorFacadeId.value === null
        ? null
        : Number(calc.colorFacadeId.value)
      calc.updateOrCreateBlock('fillingFacade', buildSummaryParams(), 'Заполнение (фасад)')
    }
  } finally {
    appearanceSave.finishSave()
  }
}

async function retryAppearanceSave(): Promise<void> {
  const failedAppearance = appearanceSave.getFailedSnapshot()
  if (failedAppearance === null) return
  restoreFillingAppearance(calc, 'facade', failedAppearance)
  selectedColorId.value = failedAppearance.colorId === null
    ? null
    : Number(failedAppearance.colorId)
  await saveColor()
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

async function selectRow(row: ProfnastilRow) {
  calc.manufacturerFacadeId.value = row.manufacturerId ?? null
  calc.materialSupplierFacade.value = row.manufacturerName ?? ''
  selectedRow.value = row
  clearColor()
  if (await save(row)) {
    appearanceSave.resetToCurrent()
    await doRecalculate()
  }
}

function deselectRow() {
  calc.manufacturerFacadeId.value = null
  calc.materialSupplierFacade.value = ''
  calc.fillingProfileFacade.value = null
  calc.fillingProfileFacadeProblem.value = null
  selectedRow.value = null
  clearColor()
  calc.idFacade.value = ''
  calc.materialFacade.value = ''
  calc.thicknessFacade.value = ''
  calc.typeOfCoatingFacade.value = ''
  calc.coatingFacadeHex.value = ''
  calc.coatingFacadeImage.value = ''
  calc.reliefFacadeImage.value = ''
  appearanceSave.resetToCurrent()
}



async function validateStep(): Promise<boolean> {
  if (appearanceSaving.value || appearanceSaveFailed.value) {
    openModal('Сначала повторите сохранение цвета.')
    return false
  }
  if (!selectedRow.value) {
    openModal('Вы не заполнили этот блок!')
    return false
  }
  if (!hasRequiredFillingColor(selectedColorId.value, calc.colorFacade.value)
    || colorLoading.value || !colors.value.some(color => color.id === selectedColorId.value)) {
    openModal('Вы не выбрали цвет!')
    return false
  }
  return true
}

const { validateBeforeLeave, next: onContinue } = createStepLeaveAttempt(
  validateStep,
  () => emit('next'),
)

defineExpose({ validateBeforeLeave })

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
    appearanceSave.resetToCurrent()
  }
}, { immediate: true })

watch([catalogContext, () => selectedRow.value?.id], () => { void loadColors() })

onMounted(async () => {
  calc.setActivePage('page2_facade_profnastil')
  await loadTable()
  await loadColors()
})
</script>

<template>
  <div class="flex flex-col gap-3">

    <B24Modal
      v-model:open="showModal"
      :title="modalTitle"
      :description="modalMsg"
    >
      <template #footer="{ close }">
        <B24Button color="air-primary" @click="close">Понятно</B24Button>
      </template>
    </B24Modal>

    <div class="sticky-header-fill sticky top-0 z-10 pb-2 bg-gray-50 border-b border-gray-200 flex items-center justify-between flex-wrap gap-2">
      <B24Button label="Назад"  color="air-secondary" @click="emit('back')" />
      <span class="text-3xl font-bold flex-1 text-center">Заполнение (фасад)</span>
      <B24Button
        label="Далее"
        color="air-secondary"
        :disabled="appearanceSaving || appearanceSaveFailed"
        @click="onContinue"
      />
    </div>

    <ProfnastilMaterialTable
      :model-id="calc.modelId.value" :rows="rows" :selected-row="selectedRow"
      :loading="tableLoading" :filters="filters" :pagination="pagination"
      @update:filters="Object.assign(filters, $event)"
      @select="selectRow" @deselect="deselectRow" @page="goToPage"
    >
      <template #appearance>
        <div class="flex flex-col gap-2">
          <label class="font-semibold">Цвет</label>
          <ColorSelectMenu
            :model-value="selectedColorId ?? undefined"
            value-key="id"
            :items="colorSelectItems"
            placeholder="Выберите цвет"
            :disabled="colorLoading"
            class="w-full"
            @update:model-value="chooseColor($event === undefined ? undefined : Number($event))"
          />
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
        @click="retryAppearanceSave"
      >
        Повторить
      </button>
    </div>

  </div>
</template>
