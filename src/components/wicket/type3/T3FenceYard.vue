<script setup lang="ts">
import { formatMillimeters } from '../../../app/millimeterPresentation'
import { useWicketDrawingPreview } from '../drawing/wicketDrawingPreview'
import { captureWicketFields } from '../shared/captureWicketFields'
import { useWicketStepDraft } from '../wicketStepDraft'
import { loadMaterialTable } from '../shared/materialTableSort'
import { ref, reactive, watch, onBeforeUnmount, onMounted, computed } from 'vue'
import { useCalculation } from '../../../composables/useCalculation'
import { getFillingAppearanceOptions, getFenceTable, saveWicketData, recalculate, type FenceRow, type SidingPagination } from '../../../app/api/wicket'
import { inheritedYardLaying, applyYardSnapshot } from './fenceLayingState'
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

const inheritedGap = computed(() => calc.gapName.value)
const widthLocked = computed(() => inheritedGap.value !== null && inheritedGap.value > 0)
const materialLocked = computed(() => widthLocked.value && calc.fillSide.value === 2 && !!calc.idFacade.value)
const inheritedMode = computed(() => calc.layingFacadeCode.value ?? (inheritedGap.value === 0 ? 'butt' : inheritedGap.value === null ? null : 'gap'))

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
const selectedId = ref<string | null>(calc.idYard.value ? String(calc.idYard.value) : null)
const color = {
  id: ref(calc.colorYardId.value),
  name: ref(calc.colorYard.value),
  hex: ref(calc.colorYardHex.value),
  image: ref(calc.colorYardImage.value),
}
const draft = useWicketStepDraft(owner, 'page2_yard_fence', {
  selectedId, colorId: color.id, colorName: color.name, colorHex: color.hex, colorImage: color.image,
})
useWicketDrawingPreview(() => {
  const row = selectedRow.value
  if (!row) return {}
  return {
    idYard: row.id,
    thicknessYard: String(row.widthFence),
    colorYardHex: color.hex.value,
    colorYardImage: color.image.value,
    reliefYardImage: row.profileImage ?? '',
  }
})
const tableLoading = ref(false)
let tableRevision = 0
const pagination   = ref<SidingPagination>({ page: 1, pageSize: 100, totalCount: 0, pageCount: 1 })
const lockedMaterial = computed(() => {
  if (!materialLocked.value) return null
  const id = String(calc.idFacade.value)
  const row = rows.value.find(option => String(option.id) === id)
  return { id, name: row?.profileMarking ?? row?.material ?? calc.materialFacade.value }
})
const visibleRows = computed(() => lockedMaterial.value
  ? rows.value.filter(row => String(row.id) === lockedMaterial.value?.id)
  : rows.value)
const visiblePagination = computed(() => lockedMaterial.value
  ? { page: 1, pageSize: 100, totalCount: visibleRows.value.length || Number(selectedRow.value !== null), pageCount: 1 }
  : pagination.value)

async function loadTable() {
  const revision = ++tableRevision
  const current = () => isCurrent() && revision === tableRevision
  tableLoading.value = true
  try {
    const modelId = calc.modelId.value
    const requestFilters = { ...filters, widthFence: widthLocked.value && !materialLocked.value ? [String(calc.thicknessFacade.value)] : filters.widthFence }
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

// Восстановление при загрузке данных (редактирование): id_yard может появиться после монтирования
watch(() => calc.idYard.value, (val) => {
  if (!val) return
  const saved = restoreFromCalc()
  if (saved && !selectedRow.value) {
    selectedRow.value = saved
  }
}, { immediate: true })

function restoreFromCalc(): FenceRow | null {
  if (!calc.idYard.value || (widthLocked.value && Number(calc.thicknessYard.value) !== Number(calc.thicknessFacade.value))) return null
  return {
    id:            calc.idYard.value,
    fenceFormName: calc.formYard.value,
    manufacturerId: calc.manufacturerYardId.value == null ? null : Number(calc.manufacturerYardId.value),
    manufacturerName: calc.materialSupplierYard.value,
    company:       calc.materialSupplierYard.value,
    material:      calc.materialYard.value,
    widthFence:    calc.thicknessYard.value,
    profileImage:  calc.reliefYardImage.value,
    typeOfCoating: calc.typeOfCoatingYard.value,
  }
}

async function save(row: FenceRow) {
  if (materialLocked.value && String(row.id) !== String(calc.idFacade.value)) throw new Error('Штакетник двора должен совпадать с фасадом')
  if (widthLocked.value && Number(row.widthFence) !== Number(calc.thicknessFacade.value)) throw new Error('Ширина штакетника двора должна совпадать с фасадом')
  if (!isCurrent()) throw new Error('Расчёт изменился')

  if (String(calc.idYard.value) !== String(row.id) || Number(calc.thicknessYard.value) !== Number(row.widthFence)) {
    calc.yardButtTrimCode.value = null
    calc.yardButtTrimSide.value = null
    calc.yardButtTrim.value = null
  }
  calc.colorYardId.value = color.id.value
  calc.colorYard.value = color.name.value
  calc.colorYardHex.value = color.hex.value
  calc.colorYardImage.value = color.image.value
  calc.idYard.value                = row.id
  calc.manufacturerYardId.value = row.manufacturerId ?? null
  calc.materialSupplierYard.value = row.manufacturerName ?? ''
  calc.materialYard.value          = row.material
  calc.formYard.value              = row.fenceFormName ?? ''
  calc.thicknessYard.value         = String(row.widthFence)
  calc.typeOfCoatingYard.value   = row.typeOfCoating
  calc.reliefYardImage.value       = row.profileImage ?? ''

  const yardSnapshot = await inheritedYardLaying(calc, inheritedMode.value, inheritedGap.value)
  if (!isCurrent()) throw new Error('Расчёт изменился')

  calc.updateOrCreateBlock('fillingYard', [
    { paramCode: 'materialManufacturer', name: 'Производитель материала', value: calc.materialSupplierYard.value },
    { paramCode: 'material', name: 'Материал',                value: row.material },
    { paramCode: 'fenceWidth', name: 'Ширина штакетника',       value: String(row.widthFence) },
    { paramCode: 'coating', name: 'Тип покрытия',            value: row.typeOfCoating },
    { paramCode: 'color', name: 'Цвет', value: calc.colorYard.value },
  ], 'Заполнение (двор)')

  try {
    applyYardSnapshot(calc, yardSnapshot)
    await saveWicketData({
      ...calc.getBaseSavePayload(), applySharedFenceLaying: true,
      idYard:                row.id,
      ...yardSnapshot,
      ...(edgeFields.value?.selected != null ? { fenceEdgeYardId: edgeFields.value.selected } : {}),
      materialYardGlob:     calc.materialYardGlob.value ?? calc.materialFacadeGlob.value,
      manufacturerYardId: calc.manufacturerYardId.value,
      materialSupplierYard: calc.materialSupplierYard.value,
      materialYard:           row.material,
      widthFenceYard:         String(row.widthFence),
      typeOfCoatingYard:   row.typeOfCoating,
      colorYard:             calc.colorYard.value,
    })
    if (isCurrent()) applyYardSnapshot(calc, yardSnapshot)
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
    calc.idYard, calc.manufacturerYardId, calc.materialSupplierYard, calc.materialYard,
    calc.formYard, calc.thicknessYard, calc.typeOfCoatingYard, calc.reliefYardImage,
    calc.colorYardId, calc.colorYard, calc.colorYardHex, calc.colorYardImage,
    calc.fenceEdgeYardId, calc.layingYardCode, calc.gapYardMm, calc.numberOfSticksYard,
    calc.yardTrimCode, calc.yardButtTrimCode, calc.yardButtTrimSide, calc.yardButtTrim,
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
  if (materialLocked.value) return
  if (saving.value || edgeSaving.value) return
  const revision = ++selectionRevision
  if (String(calc.idYard.value) !== String(row.id)) {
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
  if (!selectedRow.value || (widthLocked.value && Number(selectedRow.value.widthFence) !== Number(calc.thicknessFacade.value))) {
    selectionAttempted.value = true
    return false
  }
  if (appearanceFields.value?.validate?.() === false || edgeFields.value?.edgeValid === false) return false
  const edge = edgeFields.value?.selected
  if (!await persistSelection(selectedRow.value)) return false
  if (edge != null) calc.fenceEdgeYardId.value = edge
  await doRecalculate()
  return true
}

async function onContinue(): Promise<void> { if (await confirm()) emit('next') }

onMounted(async () => {
  calc.setActivePage('page2_yard_fence')
  await loadTable()
  if (!isCurrent()) return
  draft.restore()
  const restored = rows.value.find(row => String(row.id) === selectedId.value)
  if (restored) selectedRow.value = restored
  if (materialLocked.value) {
    selectedRow.value = rows.value.find(row => String(row.id) === String(calc.idFacade.value)) ?? selectedRow.value
    selectedId.value = selectedRow.value ? String(selectedRow.value.id) : null
    if (color.id.value == null) {
      color.id.value = calc.colorFacadeId.value
      color.name.value = calc.colorFacade.value
      color.hex.value = calc.colorFacadeHex.value
      color.image.value = calc.colorFacadeImage.value
    }
  }
})
</script>

<template>
  <div class="flex flex-col gap-3">

    <div class="sticky-header-fill sticky top-0 z-10 pb-2 bg-gray-50 border-b border-gray-200 flex items-center justify-between flex-wrap gap-2">
      <B24Button label="Назад"  color="air-secondary" @click="emit('back')" />
      <span class="text-3xl font-bold flex-1 text-center">Двор — материал</span>
      <B24Button label="Далее" :disabled="(saving || edgeSaving) || !selectedRow || appearanceFields?.colorValid === false" color="air-secondary" @click="onContinue" />
    </div>

    <p class="text-center text-sm" data-testid="inherited-laying">
      Укладка как на фасаде: {{ inheritedMode === 'butt' ? 'встык' : `с зазором ${formatMillimeters(inheritedGap)} мм` }}.
      <template v-if="widthLocked">Ширина штакетника {{ formatMillimeters(calc.thicknessFacade.value) }} мм.</template>
      <template v-else>Ширину штакетника можно выбрать другую.</template>
    </p>
    <p v-if="saveError" role="alert" class="text-red-700">{{ saveError }}</p>

    <p v-if="selectionAttempted && (!selectedRow || (widthLocked && Number(selectedRow.widthFence) !== Number(calc.thicknessFacade.value)))" role="alert" class="text-sm text-red-700">Выберите материал заполнения</p>
    <FenceMaterialTable
      :locked-material="lockedMaterial" :selected-first="widthLocked" :model-id="calc.modelId.value" :rows="visibleRows" :selected-row="selectedRow"
      :loading="tableLoading" :filters="filters" :pagination="visiblePagination"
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
            side="yard"
            :show-manufacturer="false"
            full-width
            :disabled="saving || edgeSaving"
            :color-selection="color"
          />
          <T3FenceEdge
            :key="String(selectedRow.id)" :material="selectedRow.id" ref="edgeFields"
            side="yard" embedded :disabled="saving" @busy="edgeSaving = $event"
          />
        </div>
      </template>
    </FenceMaterialTable>
  </div>
</template>
