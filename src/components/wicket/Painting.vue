<script setup lang="ts">
import ColorSelectMenu from './shared/ColorSelectMenu.vue'
import './shared/catalogTable.css'
import MaterialFilterMenu from './shared/MaterialFilterMenu.vue'
import MaterialSortHeader from './shared/MaterialSortHeader.vue'
import { numericMaterialValue, useMaterialTableSort } from './shared/materialTableSort'
import PaintCatalogTable from './shared/PaintCatalogTable.vue'
import { wicketFailureMessage } from '../../app/wicketFailureMessage'
import { formatMaterialPrice } from './shared/materialPrice'
import { isParticipantRole, participantRoleLabel } from '../../app/participantRoles'
import { withoutSummaryBlock } from '../../app/summaryCodes'
import PaintingProviders from './PaintingProviders.vue'
import PaintNoteField from './PaintNoteField.vue'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useCalculation } from '../../composables/useCalculation'
import { getColorShield, recalculate, saveWicketData } from '../../app/api/wicket'
import type { PaintItem, PaintCategoryItem } from '../../app/api/wicket.types'
import { selectPaintColor } from './paintSelection'
import { createStepLeaveAttempt } from './stepLeaveAttempt'
import { useWicketStepDraft } from './wicketStepDraft'
const props = withDefaults(defineProps<{ mode?: 'paint' | 'primer' }>(), { mode: 'paint' })
const primerStep = computed(() => props.mode === 'primer')
const emit = defineEmits<{ (e: 'next'): void; (e: 'back'): void }>()
const calc = useCalculation()
const contextKey = () => `${calc.orderId.value}:${calc.productRowId.value}:${calc.modelId.value}`
const initialContext = contextKey()
let mounted = true
const current = () => mounted && contextKey() === initialContext
onUnmounted(() => {
  if (current()) calc.colorShieldPreviewHex.value = null
  mounted = false
})
const paints = ref<PaintItem[]>([])
const categories = ref<PaintCategoryItem[]>([])
const category = ref<number | null>(null)
const draftPaintId = ref<number | null>(calc.paintId.value)
const draftColorId = ref<number | null>(calc.paintColorId.value)
const draftPrimerId = ref<number | null>(calc.primerId.value)
const loading = ref(true)
const saving = ref(false)
let pendingSave: Promise<boolean> | null = null
const draftNote = ref(calc.colorShieldNote.value)
const draftPerformer = ref<string>(calc.doesPaintingFrame.value)
const draft = useWicketStepDraft(calc.getCurrentProductRowContext(), primerStep.value ? 'page_priming' : 'page_painting', {
  category, draftPaintId, draftColorId, draftPrimerId, draftNote, draftPerformer,
})
const submitted = ref(false)
const error = ref('')
const catalogError = ref('')
const selectedPaint = computed(() => paints.value.find(item => item.id === draftPaintId.value))
const selectedColor = computed(() => selectedPaint.value?.colors.find(item => item.id === draftColorId.value))
const customerPainting = computed(() => draftPerformer.value === 'customer')
const isCatalogCategory = (item: PaintCategoryItem) => item.isFixedColor && !item.isCustomerSupplied
const catalogCategories = computed(() => categories.value.filter(isCatalogCategory))
const categoryCards = computed(() => {
  const first = catalogCategories.value[0]
  return categories.value
    .filter(item => !isCatalogCategory(item) || item.id === first?.id)
    .map(item => {
      if (item.isCustomerSupplied) return { ...item, name: 'Краска заказчика' }
      return {
        ...item,
        name: isCatalogCategory(item)
          ? 'Краска исполнителя стандартная/нестандартная'
          : 'Краска исполнителя индивидуальная',
      }
    })
})
const tableMode = computed(() => catalogCategories.value.some(item => item.id === category.value))
const tablePaints = computed(() => paints.value.filter(item => item.isFixedColor && !item.isCustomerSupplied))
const selectedCategory = computed(() => categories.value.find(item => item.id === category.value))
const customerPaint = computed(() => selectedCategory.value?.isCustomerSupplied === true)
const paintingBehavior = computed(() => selectedPaint.value ?? selectedCategory.value)
const individual = computed(() => paintingBehavior.value?.isFixedColor === false)
const requiresNote = computed(() => paintingBehavior.value?.requiresColorNote === true)
const primers = computed(() => {
  if (!customerPaint.value) return selectedPaint.value?.primers ?? []
  const compatible = paints.value
    .filter(item => item.paintCategoryId === category.value)
    .flatMap(item => item.primers)
  return [...new Map(compatible.map(item => [item.id, item])).values()]
})
const paintItems = computed(() => paints.value.filter(item => category.value == null || item.paintCategoryId === category.value))
const paintNameFilter = ref<string[]>([])
const paintTypeFilter = ref<string[]>([])
const paintNameOptions = computed(() => paintItems.value.map(item => ({ id: String(item.id), name: item.name })))
const paintTypeKey = (item: PaintItem): string => String(item.paintTypeId ?? 'none')
const paintTypeOptions = computed(() => [...new Map(paintItems.value.map(item => [
  paintTypeKey(item), { id: paintTypeKey(item), name: paintTypeLabel(item) },
])).values()])
function paintTypeLabel(item: PaintItem): string {
  return item.paintTypeName ?? 'Без типа'
}
const paintColumns = [
  { code: 'name', label: 'Наименование', value: (item: PaintItem) => item.name },
  { code: 'type', label: 'Тип краски', value: paintTypeLabel },
  { code: 'price', label: 'Цена за м²', value: (item: PaintItem) => numericMaterialValue(item.priceM2) },
]
const { sortedRows: sortedPaints, sortColumn: paintSortColumn, sortDirection: paintSortDirection, sortBy: sortPaints } = useMaterialTableSort(() => {
  const names = new Set(paintNameFilter.value)
  const types = new Set(paintTypeFilter.value)
  return paintItems.value.filter(item =>
    (!names.size || names.has(String(item.id))) && (!types.size || types.has(paintTypeKey(item))))
}, paintColumns)
const colorItems = computed(() => (selectedPaint.value?.colors ?? []).map(item => ({ id: String(item.id), label: item.label ?? item.name, hex: item.hex })))
const primerSearch = ref('')
const primerColumns = [
  { code: 'name', label: 'Грунтовка', value: (item: (typeof primers.value)[number]) => item.name },
  { code: 'price', label: 'Цена за м²', value: (item: (typeof primers.value)[number]) => numericMaterialValue(item.priceM2) },
]
const { sortedRows: sortedPrimers, sortColumn, sortDirection, sortBy } = useMaterialTableSort(() => {
  const query = primerSearch.value.trim().toLocaleLowerCase('ru')
  return primers.value.filter(item => item.name.toLocaleLowerCase('ru').includes(query))
}, primerColumns)
const unchangedUnavailable = computed(() => calc.paintSelectionUnavailable.value && calc.paintSelection.value?.isPaintAvailable === true && draftPaintId.value === calc.paintId.value && draftColorId.value === calc.paintColorId.value)
function numberId(value: string | number | null): number | null { return value == null || value === '' ? null : Number(value) }
function resetPaintFilters(): void {
  paintNameFilter.value = []
  paintTypeFilter.value = []
}
function onCategoryChange(id: number): void {
  if (saving.value || category.value === id) return
  category.value = id
  resetPaintFilters()
  error.value = ''
  if (selectedPaint.value?.paintCategoryId !== id && !(tableMode.value && selectedPaint.value?.isFixedColor && !selectedPaint.value.isCustomerSupplied)) {
    draftPaintId.value = null
    draftColorId.value = null
    draftNote.value = ''
    calc.colorShieldPreviewHex.value = ''
  }
}
function onTableSelect(paintId: number, colorId: number): void {
  if (saving.value || loading.value) return
  const paint = tablePaints.value.find(item => item.id === paintId)
  if (!paint?.colors.some(item => item.id === colorId)) return
  draftPaintId.value = paintId
  draftColorId.value = colorId
  if (!paint.requiresColorNote) draftNote.value = ''
  updatePreview()
}
function onPaintChange(id: number, event: MouseEvent): void {
  if (loading.value || saving.value || draftPaintId.value === id) {
    event.preventDefault()
    return
  }
  draftPaintId.value = id
  if (selectedPaint.value?.isFixedColor && !selectedPaint.value.requiresColorNote) draftNote.value = ''
  draftColorId.value = selectPaintColor(selectedPaint.value?.colors ?? [], draftColorId.value)
  updatePreview()
}
function updatePreview(): void {
  if (primerStep.value) return
  const paintChanged = draftPaintId.value !== calc.paintId.value || draftColorId.value !== calc.paintColorId.value
  calc.colorShieldPreviewHex.value = customerPainting.value || !paintChanged ? null : selectedColor.value?.hex ?? ''
}
watch(customerPainting, updatePreview)
function onColorChange(value: string | number | null): void {
  if (saving.value) return
  draftColorId.value = numberId(value)
  updatePreview()
}
function onPrimerChange(id: number): void {
  if (loading.value || saving.value) return
  draftPrimerId.value = draftPrimerId.value === id ? null : id
}
function syncSummary(): void {
  const params = [
    { paramCode: 'paintProduct', name: 'Краска', value: calc.paintName.value },
    { paramCode: 'color', name: 'Цвет рамы', value: calc.colorShieldName.value },
    { paramCode: 'paintProvider', name: 'Поставщик краски', value: participantRoleLabel('provide', calc.providesPaint.value) },
    { paramCode: 'paintingPerformer', name: 'Окраска каркаса', value: participantRoleLabel('perform', calc.doesPaintingFrame.value) },
  ]
  if (calc.paintSummaryCategoryName.value) params.push({ paramCode: 'paintCategory', name: 'Категория краски', value: calc.paintSummaryCategoryName.value })
  if (calc.colorShieldNote.value.trim()) params.push({ paramCode: 'paintNote', name: 'Примечание к цвету краски', value: calc.colorShieldNote.value.trim() })
  if (calc.primerName.value) params.push({ paramCode: 'primer', name: 'Грунтовка', value: calc.primerName.value })
  calc.setCodedBlock('painting', 'Окраска', params)
}
function save(): Promise<boolean> {
  if (pendingSave) return pendingSave
  saving.value = true
  pendingSave = saveSelection().finally(() => {
    saving.value = false
    pendingSave = null
  })
  return pendingSave
}

const selectionValid = computed(() => {
  if (customerPainting.value) return true
  const paint = selectedPaint.value
  if (paint?.requiresColorNote && !draftNote.value.trim()) return false
  if (customerPaint.value) return !!draftNote.value.trim()
  if (unchangedUnavailable.value) return true
  return !loading.value && !!paint && (!paint.isFixedColor || !!selectedColor.value)
})

async function saveSelection(): Promise<boolean> {
  if (!current()) return false
  const paint = selectedPaint.value
  const color = selectedColor.value
  if (!customerPainting.value && !customerPaint.value && !unchangedUnavailable.value) {
    if (loading.value || !paint) return false
    if (paint.isFixedColor && !color) return false
  }
  const preserve = customerPainting.value || (!customerPaint.value && unchangedUnavailable.value)
  const acceptsNote = paint != null && (!paint.isFixedColor || paint.requiresColorNote)
  const editNote = !customerPainting.value && acceptsNote
  if (editNote && paint?.requiresColorNote && !draftNote.value.trim()) {
    if (!tableMode.value && !sortedPaints.value.some(item => item.id === paint.id)) resetPaintFilters()
    return false
  }
  const saveCustomerPaint = !preserve && customerPaint.value
  if (saveCustomerPaint && !draftNote.value.trim()) {
    return false
  }
  const note = editNote || saveCustomerPaint ? draftNote.value.trim() : preserve ? calc.colorShieldNote.value.trim() : ''
  const paintId = preserve ? calc.paintId.value : saveCustomerPaint ? null : draftPaintId.value
  const paintColorId = preserve ? calc.paintColorId.value : !saveCustomerPaint && paint?.isFixedColor ? draftColorId.value : null
  const primer = primers.value.find(item => item.id === (primerStep.value ? draftPrimerId.value : calc.primerId.value))
  const primerId = preserve ? calc.primerId.value : primer?.id ?? null
  const performer = isParticipantRole(draftPerformer.value) ? draftPerformer.value : null
  const values = draft.snapshot()
  const applyResponse = calc.beginCoverStripMutation()
  try {
    const response = await saveWicketData({
      ...calc.getBaseSavePayload(),
      providesPaintCode: preserve ? calc.providesPaintCode.value : saveCustomerPaint ? 'customer' : 'manufacturer',
      doesPaintingFrameCode: performer,
      doesAssembly: calc.doesAssembly.value,
      paintId, paintColorId, primerId,
      colorShieldNote: note,
    })
    if (!current() || !applyResponse(response)) return false
    draft.confirmed(values)
    calc.doesPaintingFrame.value = performer ?? ''
    calc.colorShieldNote.value = note
    if (!preserve) {
      calc.paintName.value = saveCustomerPaint ? 'Краска заказчика' : paint?.name ?? ''
      calc.paintSummaryCategoryName.value = saveCustomerPaint ? 'Заказчика' : paint?.paintCategoryName ?? ''
      calc.paintId.value = paintId
      calc.paintColorId.value = paintColorId
      calc.paintSelectionUnavailable.value = false
      calc.paintSelection.value = !saveCustomerPaint && paint ? { isFixedColor: paint.isFixedColor, requiresColorNote: paint.requiresColorNote, isPaintAvailable: true } : null
      calc.colorShieldName.value = saveCustomerPaint ? '' : color?.name ?? ''
      calc.colorShieldHex.value = saveCustomerPaint ? '' : color?.hex ?? ''
      calc.providesPaint.value = saveCustomerPaint ? 'customer' : 'manufacturer'
      calc.primerId.value = primerId
      calc.primerName.value = primer?.name ?? ''
    }
    calc.colorShieldPreviewHex.value = null
    syncSummary()
    error.value = ''
  } catch (cause) {
    if (current()) error.value = wicketFailureMessage(cause, primerStep.value ? 'Не удалось сохранить грунтовку' : 'Не удалось сохранить окраску')
    return false
  }
  if (calc.priceRetail.value && !calc.coverStrips.value.some(row => row.requiresColorConfirmation)) {
    try {
      const result = await recalculate({
        ...calc.getCurrentProductRowContext(),
        productType: calc.productType.value,
        model: calc.model.value,
      })
      if (!current() || !applyResponse(undefined)) return false
      calc.updatePriceBlock(result.priceDealer, result.priceRetail)
    } catch {
      if (!current() || !applyResponse(undefined)) return false
      calc.priceRetail.value = ''
      calc.priceDealer.value = ''
      calc.data.value = withoutSummaryBlock(calc.data.value, 'price')
    }
  }
  return true
}


async function validateAndSave(): Promise<boolean> { submitted.value = true; return await save() }
const { validateBeforeLeave, next } = createStepLeaveAttempt(validateAndSave, () => emit('next'))
defineExpose({ validateBeforeLeave: (direction?: 'back' | 'forward') => direction === 'back' || (direction === 'forward' ? !saving.value && !draft.hasChanges() : validateBeforeLeave()) })
async function load(): Promise<void> {
  loading.value = true
  catalogError.value = ''
  try {
    const response = await getColorShield(calc.modelId.value)
    if (!current()) return
    paints.value = response.colorShield
    if (selectedPaint.value && !calc.paintSelectionUnavailable.value) {
      draftColorId.value = selectPaintColor(selectedPaint.value.colors, draftColorId.value)
    }
    categories.value = response.paintCategories ?? []
    const initialCategory = categories.value.find(item => item.id === selectedPaint.value?.paintCategoryId)
      ?? categories.value.find(item => item.isCustomerSupplied && calc.providesPaintCode.value === 'customer')
    category.value = initialCategory && isCatalogCategory(initialCategory)
      ? catalogCategories.value[0]?.id ?? null
      : initialCategory?.id ?? categories.value[0]?.id ?? null
  } catch { if (current()) catalogError.value = 'Не удалось загрузить краски' }
  finally { if (current()) loading.value = false }
}
onMounted(async () => {
  calc.setActivePage(primerStep.value ? 'page_priming' : 'page_painting')
  await load()
  if (!current()) return
  draft.restore()
  if (draft.hasChanges()) updatePreview()
})
</script>

<template>
  <div class="flex flex-col gap-4">
    <div class="sticky-header-fill sticky top-0 z-10 pb-2 bg-gray-50 border-b border-gray-200 flex items-center justify-between flex-wrap gap-2">
      <B24Button label="Назад" color="air-secondary" :disabled="saving" @click="!saving && emit('back')" />
      <span class="text-2xl font-bold flex-1 text-center">{{ primerStep ? 'Грунтовка' : 'Окраска' }}</span>
      <B24Button label="Далее" color="air-secondary" :disabled="saving || (!primerStep && !selectionValid) || (loading && !customerPainting)" @click="next" />
    </div>
    <PaintingProviders v-if="!primerStep" v-model="draftPerformer" :disabled="saving" />
    <div v-if="error && customerPainting" role="alert" class="text-red-600">{{ error }}</div>
    <p v-if="primerStep && customerPainting">Окраску выполняет заказчик. Выбор грунтовки не требуется.</p>
    <template v-if="!customerPainting">
      <template v-if="!primerStep">
      <div role="group" aria-label="Категория краски" class="flex flex-wrap justify-center gap-3 p-1 wicket-choice-group">
        <button v-for="item in categoryCards" :key="item.id" type="button" class="paint-category-card" :data-paint-category="item.id" :aria-pressed="category === item.id" :disabled="loading || saving" @click="onCategoryChange(item.id)">{{ item.name }}</button>
      </div>
      <p v-if="unchangedUnavailable" role="status">Сохранённый выбор недоступен: {{ calc.colorShieldName.value }}. Его можно сохранить без изменений или выбрать новую краску и цвет.</p>
      <p v-if="loading">Загрузка красок…</p>
      <p v-if="!loading && !customerPaint && !(tableMode ? tablePaints.length : paintItems.length)" role="status">В этой категории пока нет доступных красок.</p>
      <div v-if="error || catalogError" role="alert" class="text-red-600 whitespace-pre-line">{{ error || catalogError }}<B24Button v-if="catalogError" label="Повторить загрузку" :disabled="saving" @click="load" /></div>
      <p v-if="submitted && !loading && !customerPaint && !unchangedUnavailable && (!selectedPaint || (tableMode && selectedPaint.isFixedColor && !selectedColor))" role="alert" class="text-sm text-red-600">{{ tableMode ? 'Выберите краску и цвет в таблице.' : 'Выберите краску из списка.' }}</p>
      <PaintNoteField v-if="customerPaint" v-model="draftNote" customer-supplied :disabled="saving"
        :required="true" :submitted="submitted" />
      <PaintCatalogTable v-else-if="tableMode" :paints="tablePaints" :paint-id="draftPaintId" :color-id="draftColorId" :disabled="loading || saving" @select="onTableSelect">
        <template v-if="selectedPaint && requiresNote" #appearance>
          <PaintNoteField v-model="draftNote" :disabled="saving" :required="requiresNote"
            :submitted="submitted" />
        </template>
      </PaintCatalogTable>
      <div v-else-if="paintItems.length" class="flex flex-col gap-2">
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <MaterialFilterMenu v-model="paintNameFilter" label="Наименование" search-placeholder="Поиск по наименованию"
            :options="paintNameOptions" :disabled="saving" />
          <MaterialFilterMenu v-model="paintTypeFilter" label="Тип краски" search-placeholder="Поиск по типу краски"
            :options="paintTypeOptions" :disabled="saving" />
        </div>
        <div class="catalog-table-container filling-table-scroll" tabindex="0" role="region" aria-label="Доступные краски">
          <table class="catalog-table" data-testid="paint-product">
            <thead class="sticky top-0 z-[9]">
              <tr>
                <th scope="col" class="catalog-table-choice">Выбрать</th>
                <MaterialSortHeader v-for="column in paintColumns" :key="column.code"
                  :code="column.code" :label="column.label" :class="{ 'text-right': column.code === 'price' }"
                  :direction="paintSortColumn === column.code ? paintSortDirection : undefined" @sort="sortPaints" />
              </tr>
            </thead>
            <tbody>
              <template v-for="item in sortedPaints" :key="item.id">
                <tr class="catalog-table-hoverable"
                  :class="{ selected: draftPaintId === item.id }">
                  <td class="catalog-table-choice">
                    <input type="checkbox" :value="item.id" :aria-label="item.name" :data-paint-product-checkbox="item.id"
                      :checked="draftPaintId === item.id" :disabled="loading || saving" @click="onPaintChange(item.id, $event)" />
                  </td>
                  <td class="font-semibold">{{ item.name }}</td>
                  <td>{{ paintTypeLabel(item) }}</td>
                  <td class="text-right whitespace-nowrap">{{ formatMaterialPrice(item.priceM2) }}</td>
                </tr>
                <tr v-if="draftPaintId === item.id && (individual || requiresNote)" class="bg-gray-50">
                  <td :colspan="paintColumns.length + 1">
                    <PaintNoteField v-model="draftNote" :disabled="saving" :required="requiresNote"
                      :submitted="submitted" />
                  </td>
                </tr>
              </template>
              <tr v-if="!sortedPaints.length">
                <td :colspan="paintColumns.length + 1" class="text-center text-gray-600">Краски не найдены</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <label v-if="!customerPaint && !tableMode && !individual" class="flex flex-col gap-2"><span class="font-semibold wicket-field-heading">Цвет рамы</span>
        <ColorSelectMenu data-testid="paint-color" :aria-invalid="!!selectedPaint?.isFixedColor && !selectedColor && !unchangedUnavailable" :model-value="draftColorId == null ? '' : String(draftColorId)" :items="colorItems" value-key="id" placeholder="Выберите цвет" :disabled="loading || saving || !selectedPaint" @update:model-value="onColorChange($event ?? null)" />
        <span v-if="submitted && selectedPaint?.isFixedColor && !selectedColor && !unchangedUnavailable" role="alert" class="text-sm text-red-600">Выберите цвет из списка.</span>
      </label>
      </template>
      <p v-if="primerStep && loading">Загрузка грунтовок…</p>
      <div v-if="primerStep && (error || catalogError)" role="alert" class="text-red-600 whitespace-pre-line">{{ error || catalogError }}<B24Button v-if="catalogError" label="Повторить загрузку" :disabled="saving" @click="load" /></div>
      <p v-if="primerStep && !loading && !selectedPaint && !customerPaint">Сначала выберите краску на предыдущем шаге.</p>
      <div v-if="primerStep && (selectedPaint || customerPaint)" class="flex flex-col gap-2">
        <p class="font-semibold wicket-field-heading">Грунтовка (необязательно)</p>
        <p v-if="!primers.length">Для выбранной краски совместимые грунтовки не заданы.</p>
        <template v-else>
          <input v-model="primerSearch" type="search" aria-label="Поиск по названию грунтовки"
            placeholder="Поиск по названию грунтовки" class="w-full rounded-md border border-gray-300 bg-white px-3 py-2" />
          <div class="catalog-table-container" tabindex="0" role="region" aria-label="Доступные грунтовки">
            <table class="catalog-table" data-testid="paint-primer">
              <thead>
                <tr>
                  <th scope="col" class="catalog-table-choice">Выбрать</th>
                  <MaterialSortHeader v-for="column in primerColumns" :key="column.code"
                    :code="column.code" :label="column.label" :class="{ 'text-right': column.code === 'price' }"
                    :direction="sortColumn === column.code ? sortDirection : undefined" @sort="sortBy" />
                </tr>
              </thead>
              <tbody>
                <tr v-for="item in sortedPrimers" :key="item.id" class="catalog-table-hoverable"
                  :class="{ selected: draftPrimerId === item.id }">
                  <td class="catalog-table-choice">
                    <input type="checkbox" :value="item.id" :aria-label="item.name"
                      :checked="draftPrimerId === item.id" :disabled="loading || saving" @change="onPrimerChange(item.id)" />
                  </td>
                  <td class="font-semibold">{{ item.name }}</td>
                  <td class="text-right whitespace-nowrap">{{ formatMaterialPrice(item.priceM2) }}</td>
                </tr>
                <tr v-if="!sortedPrimers.length">
                  <td colspan="3" class="text-center text-gray-600">Грунтовки не найдены</td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </div>
    </template>
  </div>
</template>
<style scoped>
.paint-category-card {
  width: 100%;
  max-width: 300px;
  cursor: pointer;
  border: 2px solid #e5e7eb;
  border-radius: 12px;
  background: #fff;
  color: #000;
  padding: 12px;
  font-size: 14px;
  font-weight: 600;
  text-align: center;
}
.paint-category-card:hover { border-color: #93c5fd; }
.paint-category-card[aria-pressed="true"] {
  border-color: #3b82f6;
  box-shadow: 0 0 0 3px rgb(59 130 246 / 15%);
  background: #eff6ff;
}
.paint-category-card:focus-visible { outline: 2px solid #2563eb; outline-offset: 3px; }
.paint-category-card:disabled { cursor: wait; opacity: .6; }
</style>
