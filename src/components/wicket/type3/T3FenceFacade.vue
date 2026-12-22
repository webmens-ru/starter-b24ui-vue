<script setup lang="ts">
import { useWicketDrawingPreview } from '../drawing/wicketDrawingPreview'
import { captureWicketFields } from '../shared/captureWicketFields'
import { useWicketStepDraft } from '../wicketStepDraft'
import { loadMaterialTable } from '../shared/materialTableSort'
import { ref, reactive, watch, onBeforeUnmount, onMounted } from 'vue'
import { useCalculation } from '../../../composables/useCalculation'
import { getFillingAppearanceOptions, getFenceTable, saveWicketData, recalculate, type FenceRow, type SidingPagination } from '../../../app/api/wicket'
import { reconcileFacadeLaying, inheritedYardLaying, applyYardSnapshot } from './fenceLayingState'
import FenceMaterialTable from '../shared/FenceMaterialTable.vue'
import FillingAppearanceFields from '../shared/FillingAppearanceFields.vue'
import T3FenceEdge from './T3FenceEdge.vue'

const emit = defineEmits<{
  (e: 'next'): void
  (e: 'back'): void
}>()

const calc = useCalculation()
let disposed = false
const owner = calc.getCurrentProductRowContext()
const isCurrent = () => !disposed && calc.orderId.value === owner.orderId && calc.productRowId.value === owner.productRowId && String(calc.modelId.value) === String(owner.modelId)
onBeforeUnmount(() => { disposed = true })
const yardCleared = ref(false)
const saving = ref(false)
const edgeSaving = ref(false)
const saveError = ref('')
const appearanceFields = ref<{ validate: () => boolean; colorValid: boolean } | null>(null)
const edgeFields = ref<{ selected: number | null; edgeValid: boolean; hasChanges: () => boolean; confirmDraft: () => void } | null>(null)
function validateBeforeLeave(direction?: 'back' | 'forward'): boolean | Promise<boolean> {
  if (saving.value || edgeSaving.value) return false
  if (direction === 'back') return true
  if (direction === 'forward') return !draft.hasChanges() && !edgeFields.value?.hasChanges?.()
  return confirm()
}
defineExpose({ validateBeforeLeave })

const selectionAttempted = ref(false)

const filters = reactive({
  profileIds: [] as string[],
  companies:     [] as string[],
  fenceForm: [] as string[],
  manufacturers: [] as string[],
  materials:     [] as string[],
  widthFence:    [] as string[],
  typeOfCoating: [] as string[],
})

const rows         = ref<FenceRow[]>([])
const selectedRow  = ref<FenceRow | null>(null)
const selectedId = ref<string | null>(calc.idFacade.value ? String(calc.idFacade.value) : null)
const color = {
  id: ref(calc.colorFacadeId.value),
  name: ref(calc.colorFacade.value),
  hex: ref(calc.colorFacadeHex.value),
  image: ref(calc.colorFacadeImage.value),
}
const draft = useWicketStepDraft(owner, 'page2_facade_fence', {
  selectedId, colorId: color.id, colorName: color.name, colorHex: color.hex, colorImage: color.image,
})
useWicketDrawingPreview(() => {
  const row = selectedRow.value
  if (!row) return {}
  return {
    idFacade: row.id,
    thicknessFacade: String(row.widthFence),
    colorFacadeHex: color.hex.value,
    colorFacadeImage: color.image.value,
    reliefFacadeImage: row.profileImage ?? '',
  }
})
const tableLoading = ref(false)
let tableRevision = 0
const pagination   = ref<SidingPagination>({ page: 1, pageSize: 100, totalCount: 0, pageCount: 1 })
async function loadTable() {
  const revision = ++tableRevision
  const current = () => isCurrent() && revision === tableRevision
  tableLoading.value = true
  try {
    const modelId = calc.modelId.value
    const requestFilters = { ...filters }
    const result = await loadMaterialTable(page => getFenceTable(modelId, requestFilters, page), current)
    if (!current()) return
    rows.value        = result.table
    pagination.value  = result.pagination
  } catch (e) {
    if (!current()) return
    console.warn('getFenceTable недоступен:', e)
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

// Восстановление при загрузке данных (редактирование): id_facade может появиться после монтирования
watch(() => calc.idFacade.value, async (val) => {
  if (!val) return
  const saved = restoreFromCalc()
  if (saved && !selectedRow.value) {
    selectedRow.value = saved
  }
}, { immediate: true })

function clearGap() {
  calc.yardButtTrimCode.value = null
  calc.yardButtTrimSide.value = null
  calc.yardButtTrim.value = null
  calc.facadeButtTrimCode.value = null
  calc.facadeButtTrimSide.value = null
  calc.facadeButtTrim.value = null
  calc.layingFacadeCode.value = null
  calc.gapId.value = null
  calc.gapName.value = null
  calc.numberOfSticks.value = null
}

function restoreFromCalc(): FenceRow | null {
  if (!calc.idFacade.value) return null
  return {
    id:            calc.idFacade.value,
    fenceFormName: calc.formFacade.value,
    manufacturerId: calc.manufacturerFacadeId.value == null ? null : Number(calc.manufacturerFacadeId.value),
    manufacturerName: calc.materialSupplierFacade.value,
    company:       calc.materialSupplierFacade.value,
    material:      calc.materialFacade.value,
    widthFence:    calc.thicknessFacade.value,
    profileImage:  calc.reliefFacadeImage.value,
    typeOfCoating: calc.typeOfCoatingFacade.value,
  }
}

async function save(row: FenceRow) {
  if (!isCurrent()) throw new Error('Расчёт изменился')
  if (String(calc.idFacade.value) !== String(row.id) && calc.facadeButtTrimCode.value !== null) clearGap()
  await reconcileFacadeLaying(calc, row.widthFence)
  if (!isCurrent()) throw new Error('Расчёт изменился')



  calc.colorFacadeId.value = color.id.value
  calc.colorFacade.value = color.name.value
  calc.colorFacadeHex.value = color.hex.value
  calc.colorFacadeImage.value = color.image.value
  calc.idFacade.value                = row.id
  calc.manufacturerFacadeId.value = row.manufacturerId ?? null
  calc.materialSupplierFacade.value = row.manufacturerName ?? ''
  calc.materialFacade.value          = row.material
  calc.formFacade.value              = row.fenceFormName ?? ''
  // widthFence сохраняем в поле thicknessFacade (общая колонка ассортимента)
  calc.thicknessFacade.value         = String(row.widthFence)
  calc.typeOfCoatingFacade.value   = row.typeOfCoating
  calc.reliefFacadeImage.value       = row.profileImage ?? ''

  const yardSnapshot = await inheritedYardLaying(calc, calc.layingFacadeCode.value ?? (calc.gapName.value === null ? null : calc.gapName.value === 0 ? 'butt' : 'gap'), calc.gapName.value, row.widthFence)
  if (!isCurrent()) throw new Error('Расчёт изменился')

  calc.updateOrCreateBlock('fillingFacade', [
    { paramCode: 'materialManufacturer', name: 'Производитель материала', value: calc.materialSupplierFacade.value },
    { paramCode: 'material', name: 'Материал',                value: row.material },
    { paramCode: 'fenceWidth', name: 'Ширина штакетника',       value: String(row.widthFence) },
    { paramCode: 'coating', name: 'Тип покрытия',            value: row.typeOfCoating },
    { paramCode: 'color', name: 'Цвет', value: calc.colorFacade.value },
  ], 'Заполнение (фасад)')

  try {
    await saveWicketData({
      ...(edgeFields.value?.selected != null ? { fenceEdgeFacadeId: edgeFields.value.selected } : {}),
      ...calc.getBaseSavePayload(), applySharedFenceLaying: true,
      ...yardSnapshot,
      idFacade:                row.id,
      facadeButtTrimCode: calc.facadeButtTrimCode.value,
      facadeButtTrimSide: calc.facadeButtTrimSide.value,
      layingFacadeCode: calc.layingFacadeCode.value,
      gapId: calc.gapId.value,
      gapName: calc.gapName.value,
      numberOfSticks: calc.numberOfSticks.value,
      materialFacadeGlob:     calc.materialFacadeGlob.value,
      manufacturerFacadeId: calc.manufacturerFacadeId.value,
      materialSupplierFacade: calc.materialSupplierFacade.value,
      materialFacade:          row.material,
      widthFenceFacade:        String(row.widthFence),
      typeOfCoatingFacade:   row.typeOfCoating,
      colorFacade:             calc.colorFacade.value,
    })
    if (isCurrent()) {
      applyYardSnapshot(calc, yardSnapshot)
      yardCleared.value = yardSnapshot.idYard === null
    }
  } catch (e) {
    throw e
  }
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
    if (isCurrent()) calc.updatePriceBlock(result.priceDealer, result.priceRetail)
  } catch (e) {
    console.error('Ошибка пересчёта:', e)
  }
}

async function persistSelection(row: FenceRow): Promise<boolean> {
  if (saving.value || edgeSaving.value) return false
  const restore = captureWicketFields([
    calc.idFacade, calc.manufacturerFacadeId, calc.materialSupplierFacade, calc.materialFacade,
    calc.formFacade, calc.thicknessFacade, calc.typeOfCoatingFacade, calc.reliefFacadeImage,
    calc.colorFacadeId, calc.colorFacade, calc.colorFacadeHex, calc.colorFacadeImage,
    calc.idYard, calc.materialYard, calc.materialSupplierYard, calc.manufacturerYardId,
    calc.formYard, calc.thicknessYard, calc.typeOfCoatingYard, calc.reliefYardImage,
    calc.colorYardId, calc.colorYard, calc.colorYardHex, calc.colorYardImage,
    calc.fenceEdgeYardId, calc.layingYardCode, calc.gapYardMm, calc.numberOfSticksYard,
    calc.yardTrimCode, calc.yardButtTrimCode, calc.yardButtTrimSide, calc.yardButtTrim,
    calc.gapId, calc.gapName, calc.numberOfSticks, calc.layingFacadeCode,
    calc.facadeButtTrimCode, calc.facadeButtTrimSide, calc.facadeButtTrim,
    calc.data,
  ])
  const values = draft.snapshot()
  saving.value = true
  saveError.value = ''
  try {
    await save(row)
    draft.confirmed(values)
    edgeFields.value?.confirmDraft?.()
    return true
  } catch {
    if (isCurrent()) restore()
    saveError.value = 'Не удалось сохранить материал. Нажмите «Далее», чтобы повторить.'
    return false
  } finally {
    saving.value = false
  }
}

let selectionRevision = 0
async function selectRow(row: FenceRow) {
  if (saving.value || edgeSaving.value) return
  const revision = ++selectionRevision
  if (String(calc.idFacade.value) !== String(row.id)) {
    try {
      const options = await getFillingAppearanceOptions(calc.modelId.value, 'fence', row.id)
      if (!isCurrent() || revision !== selectionRevision) return
      if (!options.colors.some(option => String(option.id) === String(color.id.value))) {
        color.id.value = null
        color.name.value = ''
        color.hex.value = ''
        color.image.value = ''
      }
    } catch {
      if (isCurrent() && revision === selectionRevision) saveError.value = 'Не удалось загрузить палитру материала. Повторите выбор.'
      return
    }
  }
  selectedRow.value = row
  selectedId.value = String(row.id)
}


async function confirm(): Promise<boolean> {
  if (!selectedRow.value) {
    selectionAttempted.value = true
    return false
  }
  if (appearanceFields.value?.validate?.() === false || edgeFields.value?.edgeValid === false) return false
  const edge = edgeFields.value?.selected
  if (!await persistSelection(selectedRow.value)) return false
  if (edge != null) calc.fenceEdgeFacadeId.value = edge
  await doRecalculate()
  return true
}

async function onContinue(): Promise<void> { if (await confirm()) emit('next') }

onMounted(async () => {
  calc.setActivePage('page2_facade_fence')
  await loadTable()
  if (!isCurrent()) return
  draft.restore()
  const restored = rows.value.find(row => String(row.id) === selectedId.value)
  if (restored) selectedRow.value = restored
})
</script>

<template>
  <div class="flex flex-col gap-3">

    <div class="sticky-header-fill sticky top-0 z-10 pb-2 bg-gray-50 border-b border-gray-200 flex items-center justify-between flex-wrap gap-2">
      <B24Button label="Назад"  color="air-secondary" @click="emit('back')" />
      <span class="text-3xl font-bold flex-1 text-center">Фасад — материал</span>
      <B24Button label="Далее" :disabled="(saving || edgeSaving) || !selectedRow || appearanceFields?.colorValid === false" color="air-secondary" @click="onContinue" />
    </div>

    <p v-if="yardCleared" role="status" class="text-center text-sm">Выберите материал двора заново: его ширина должна совпадать с фасадом.</p>
    <p v-if="saveError" role="alert" class="text-red-700">{{ saveError }}</p>

    <p v-if="selectionAttempted && !selectedRow" role="alert" class="text-sm text-red-700">Выберите материал заполнения</p>
    <FenceMaterialTable
      :model-id="calc.modelId.value" :rows="rows" :selected-row="selectedRow"
      :loading="tableLoading" :filters="filters" :pagination="pagination"
      @update:filters="Object.assign(filters, $event)"
      @select="selectRow" @page="goToPage"
    >
      <template #appearance>
        <div v-if="selectedRow" class="grid grid-cols-1 items-start gap-3 md:grid-cols-2">
          <FillingAppearanceFields
            ref="appearanceFields"
            :model-id="calc.modelId.value"
            material-group="fence"
            :fence-id="selectedRow.id"
            side="facade"
            :show-manufacturer="false"
            full-width
            :disabled="saving || edgeSaving"
            :color-selection="color"
          />
          <T3FenceEdge
            :key="String(selectedRow.id)" :material="selectedRow.id" ref="edgeFields"
            side="facade" embedded :disabled="saving" @busy="edgeSaving = $event"
          />
        </div>
      </template>
    </FenceMaterialTable>
  </div>
</template>
