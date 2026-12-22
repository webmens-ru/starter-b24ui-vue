<script setup lang="ts">
import { formatMillimeters } from '../../app/millimeterPresentation'
import { useWicketStepDraft } from './wicketStepDraft'
import './shared/catalogTable.css'
import ColorSelectMenu from './shared/ColorSelectMenu.vue'
import { formatMaterialPrice } from './shared/materialPrice'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { getCoverStrips, recalculate, saveWicketData } from '../../app/api/wicket'
import type { CoverStripCatalogItem, CoverStripSelection } from '../../app/api/wicket.types'
import { useCalculation } from '../../composables/useCalculation'
import { COVER_STRIP_NOTE_MAX_LENGTH, coverStripError, coverStripSummaryParams, coverStripStructureError, coverStripParameters, coverStripWire, isCoverStripAvailable, newCoverStripDraft } from './coverStripState'
import type { CoverStripDraft } from './coverStripState'
import { createStepLeaveAttempt } from './stepLeaveAttempt'

const emit = defineEmits<{ next: []; back: []; refreshPrice: [] }>()
const calc = useCalculation()
const items = ref<CoverStripCatalogItem[]>([])
const selectMenuUi = {
  content: 'z-[1100] w-[var(--reka-combobox-trigger-width)] max-w-[calc(100vw-2rem)]',
  viewport: 'w-full',
  item: 'h-auto min-h-[36px] py-2',
  itemLabel: 'whitespace-normal break-words text-clip',
}
const loading = ref(true)
const loadFailed = ref(false)
const error = ref('')
const submitted = ref(false)
const rows = ref<CoverStripDraft[]>(calc.coverStrips.value.map(row => ({ ...row, parameters: row.parameters.map(parameter => ({ ...parameter })) })))
const editing = ref<number | null>(null)
const originalRow = ref<CoverStripDraft | null>(null)
const draft = useWicketStepDraft({ orderId: calc.orderId.value || calc.number.value || 0, productRowId: calc.productRowId.value, modelId: calc.modelId.value }, 'page_cover_strip', {
  editing,
  originalRow: computed({ get: () => JSON.stringify(originalRow.value), set: value => { originalRow.value = JSON.parse(value) } }),
  rows: computed({ get: () => JSON.stringify(rows.value), set: value => { rows.value = JSON.parse(value) } }),
})
const pendingSaves = ref(0)
const contextKey = () => `${calc.orderId.value}:${calc.productRowId.value}:${calc.modelId.value}`
const initialContext = contextKey()
let mounted = true
const current = () => mounted && contextKey() === initialContext
onUnmounted(() => {
  mounted = false
})
const clone = (value: CoverStripSelection[]) => value.map(row => ({ ...row, parameters: row.parameters.map(p => ({ ...p })) }))
let persisted = clone(calc.coverStrips.value)
let persistedDescriptions = [...calc.coverStripDescriptions.value]
let revision = 0
let queue: Promise<boolean> = Promise.resolve(true)
const itemFor = (id: number | null) => items.value.find(item => item.materialItemId === id)
const materialOptions = computed(() => items.value.map(item => ({ id: item.materialItemId, label: `${item.name} — ${formatMaterialPrice(item.price)}/шт.` })))
function markAvailability() {
  for (const row of rows.value) row.unavailable = !isCoverStripAvailable(row, items.value)
}
const structuralValidation = computed(() => coverStripStructureError(rows.value))
const validation = computed(() => coverStripError(rows.value))
const frameDescription = computed(() => {
  const frame = calc.coverStripFrameColor.value
  if (frame?.mode === 'fixed') return frame.colorName || 'Цвет выбран'
  if (frame?.mode === 'custom') return frame.note ? `Индивидуальный цвет: ${frame.note}` : 'Индивидуальный цвет'
  return 'Цвет каркаса не задан'
})
function colorDescription(row: CoverStripDraft): string {
  const item = itemFor(row.materialItemId)
  if (!item) return '—'
  return coverStripParameters(item).map(def => {
    const colorId = row.parameters.find(p => p.attributeId === def.attributeId)?.colorId
    return def.values.find(value => value.id === colorId)?.label
  }).filter(Boolean).join(', ') || '—'
}
function descriptions(): string[] {
  return rows.value.map((row, index) => {
    const item = itemFor(row.materialItemId)
    if (!item) return calc.coverStripDescriptions.value[index] ?? `Нащельник #${row.materialItemId}`
    return [item.name, ...coverStripParameters(item).map(def => def.values.find(v => row.parameters.some(p => p.attributeId === def.attributeId && p.colorId === v.id))?.label ?? '')].filter(Boolean).join('; ')
  })
}
const materialNames = computed(() => rows.value.map((row, index) => {
  if (row.materialItemId === null) return 'Материал не выбран'
  const item = itemFor(row.materialItemId)
  return item ? item.name : calc.coverStripDescriptions.value[index] ?? `Нащельник #${row.materialItemId}`
}))
const total = computed(() => rows.value.reduce((sum, row) => sum + (Number(itemFor(row.materialItemId)?.price) || 0), 0))
function syncSummary() {
  if (!calc.coverStrips.value.length) {
    calc.data.value = calc.data.value.filter(block => block.blockCode !== 'coverStrips')
    return
  }
  calc.updateOrCreateBlock('coverStrips', coverStripSummaryParams(calc.coverStrips.value, calc.coverStripDescriptions.value), 'Нащельники')
}
function save(refreshPrice = true): Promise<boolean> {
  pendingSaves.value++
  const operation = queue.then(async () => {
    if (!current()) return false
    if (loading.value || loadFailed.value) { error.value = 'Не удалось загрузить справочник нащельников. Повторите попытку.'; return false }
    markAvailability()
    if (structuralValidation.value) { error.value = structuralValidation.value; return false }
    const wire = coverStripWire(rows.value)
    const labels = descriptions()
    const attemptedRevision = revision
    const attemptedRows = wire.map((row, index) => ({ ...rows.value[index], ...row }))
    const applyResponse = calc.beginCoverStripMutation()
    let saved = false
    try {
      const response = await saveWicketData({ ...calc.getBaseSavePayload(), coverStrips: wire })
      saved = true
      if (!current() || !applyResponse(response)) return false
      const canonical = response?.coverStrips ?? attemptedRows
      persisted = clone(canonical)
      persistedDescriptions = [...labels]
      calc.coverStrips.value = clone(canonical)
      calc.coverStripDrafts.value = clone(canonical)
      if (revision === attemptedRevision) { rows.value = clone(canonical); markAvailability() }
      calc.coverStripDescriptions.value = [...labels]
      syncSummary()
      if (refreshPrice && calc.priceRetail.value && !canonical.some(row => row.requiresColorConfirmation)) {
        const result = await recalculate({ ...calc.getCurrentProductRowContext() })
        if (!current() || !applyResponse(undefined)) return false
        calc.updatePriceBlock(result.priceDealer, result.priceRetail)
      }
      error.value = ''
      return true
    } catch {
      if (!current() || !applyResponse(undefined)) return false
      if (!saved) {
        calc.coverStrips.value = clone(persisted)
        calc.coverStripDescriptions.value = [...persistedDescriptions]
        markAvailability()
        syncSummary()
        revision++
      }
      error.value = saved ? 'Нащельники сохранены, но не удалось обновить цену. Повторите попытку.' : 'Не удалось сохранить нащельники. Повторите попытку.'
      return false
    }
  }).finally(() => { pendingSaves.value-- })
  queue = operation
  return operation
}
function changed() {
  revision++
  error.value = ''
  markAvailability()
}
function add() {
  if (rows.value.length >= 4 || editing.value !== null || pendingSaves.value) return
  editing.value = rows.value.length
  originalRow.value = null
  rows.value.push({ materialItemId: null, parameters: [] })
  changed()
}
function edit(index: number) {
  const row = rows.value[index]
  if (!row || editing.value !== null || pendingSaves.value) return
  originalRow.value = { ...row, parameters: row.parameters.map(parameter => ({ ...parameter })) }
  editing.value = index
  error.value = ''
}
function cancelEdit() {
  const index = editing.value
  if (index === null || pendingSaves.value) return
  if (originalRow.value) rows.value[index] = originalRow.value
  else rows.value.splice(index, 1)
  editing.value = null
  originalRow.value = null
  error.value = ''
  markAvailability()
}
async function saveEdit() {
  if (editing.value === null || pendingSaves.value) return
  markAvailability()
  error.value = structuralValidation.value ?? ''
  if (error.value || !await save(false) || !current()) return
  editing.value = null
  originalRow.value = null
  draft.confirmed(draft.snapshot())
}
function remove(index: number) {
  if (editing.value !== null || pendingSaves.value) return
  rows.value.splice(index, 1)
  changed()
}
function showsEditor(row: CoverStripDraft, index: number): boolean {
  return editing.value === index || row.materialItemId === null || !!row.unavailable || !!row.requiresColorConfirmation
}
function rowActions(row: CoverStripDraft, index: number) {
  const removeAction = { label: 'Удалить', color: 'air-primary-alert' as const, onSelect: () => remove(index) }
  if (row.materialItemId === null || row.unavailable || row.requiresColorConfirmation) {
    return [[removeAction]]
  }
  return [[
    { label: 'Изменить', onSelect: () => edit(index) },
    { type: 'separator' as const },
    removeAction,
  ]]
}
function materialChanged(index: number, value: unknown) {
  const id = Number(value)
  if (rows.value[index]?.materialItemId === id) return
  const item = itemFor(id)
  const note = rows.value[index]?.note
  rows.value[index] = {
    ...(item ? newCoverStripDraft(item) : { materialItemId: null, parameters: [] }),
    ...(note === undefined ? {} : { note }),
  }
  if (item) acceptCurrentFrame(index)
  changed()
}
function colorChanged(index: number, attributeId: number, value: unknown) {
  const parameter = rows.value[index]?.parameters.find(p => p.attributeId === attributeId)
  const colorId = Number(value) || null
  if (parameter && parameter.colorId !== colorId) {
    parameter.colorId = colorId
    acceptCurrentFrame(index)
  }
  changed()
}
function acceptCurrentFrame(index: number) {
  const row = rows.value[index]
  if (row && calc.coverStripFrameColor.value) {
    row.frameColorToken = calc.coverStripFrameColor.value.token
    row.requiresColorConfirmation = false
  }
}
async function confirmColor(index: number): Promise<void> {
  const row = rows.value[index]
  if (pendingSaves.value || !row?.requiresColorConfirmation || row.unavailable || !calc.coverStripFrameColor.value) return
  acceptCurrentFrame(index)
  changed()
  if (editing.value === null && !validation.value && await validateAndSave(false)) {
    emit('refreshPrice')
  }
}
async function validateAndSave(refreshPrice = true): Promise<boolean> {
  if (pendingSaves.value) return false
  submitted.value = true
  if (editing.value !== null) {
    error.value = 'Сохраните изменения или нажмите «Отмена».'
    return false
  }
  error.value = validation.value
  if (error.value) return false
  let attempted: number
  do { attempted = revision; if (!await save(refreshPrice)) return false } while (attempted !== revision)
  error.value = validation.value
  if (!error.value) draft.confirmed(draft.snapshot())
  return !error.value
}
const { validateBeforeLeave, next } = createStepLeaveAttempt(validateAndSave, () => emit('next'))
defineExpose({
  isCoverStripDraftValid: () => loading.value || loadFailed.value ? undefined : !validation.value,
  validateBeforeLeave: (direction?: 'back' | 'forward') => !pendingSaves.value && (direction === 'back' || (direction === 'forward' ? !draft.hasChanges() : validateBeforeLeave())),
})
onMounted(async () => {
  calc.setActivePage('page_cover_strip')
  try {
    const result = await getCoverStrips()
    if (!current()) return
    items.value = result.items.filter(item => coverStripParameters(item).length > 0 && coverStripParameters(item).every(def => def.values.length > 0))
    draft.restore()
    const token = calc.coverStripFrameColor.value?.token
    for (const row of [...rows.value, originalRow.value]) {
      if (row?.frameColorToken && token && row.frameColorToken !== token) row.requiresColorConfirmation = true
    }
    markAvailability()
  } catch { if (current()) loadFailed.value = true } finally { if (current()) loading.value = false }
})
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="sticky-header-fill sticky top-0 z-10 pb-2 bg-gray-50 border-b border-gray-200 flex items-center justify-between flex-wrap gap-2">
      <B24Button label="Назад" color="air-secondary" :disabled="pendingSaves > 0" @click="emit('back')" />
      <h2 class="text-2xl font-bold flex-1 text-center">Нащельник</h2>
      <B24Button label="Далее" :disabled="pendingSaves > 0 || editing !== null || !!validation" color="air-secondary" @click="next" />
    </div>
    <p v-if="error && editing === null" role="alert" class="text-sm text-red-600">{{ error }}</p>
    <p v-if="loading">Загрузка...</p>
    <p v-else-if="loadFailed" role="alert">Не удалось загрузить справочник нащельников. Повторите открытие шага.</p>
    <template v-else>
      <div class="flex flex-wrap items-center justify-between gap-3">
        <B24Button label="Добавить нащельник" color="air-primary" :disabled="rows.length >= 4 || editing !== null || pendingSaves > 0" @click="add" />
        <div class="ml-auto space-y-1 text-right text-lg font-semibold text-black">
          <p data-frame-color>Текущий цвет каркаса — {{ frameDescription }}</p>
          <p>Высота проёма — {{ Number(calc.heightProyema.value) > 0 ? `${formatMillimeters(calc.heightProyema.value)} мм` : '—' }}</p>
        </div>
      </div>
      <div class="catalog-table-container">
        <table class="catalog-table">
          <thead>
            <tr>
              <th scope="col">Наименование</th>
              <th scope="col">Цвет</th>
              <th scope="col" class="text-right">Цена за шт.</th>
              <th scope="col" class="text-right">Действия</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="!rows.length"><td colspan="4">Нащельники не добавлены</td></tr>
            <tr v-for="(row, index) in rows" :key="index" data-cover-strip-row>
              <template v-if="!showsEditor(row, index)">
                <td>
                  {{ materialNames[index] }}
                  <span v-if="row.note" class="cover-strip-note mt-1 text-sm font-normal text-gray-700" data-note-preview :title="row.note">
                    <span aria-hidden="true" class="invisible whitespace-nowrap">{{ Array.from(row.note).slice(0, 10).join('') }}{{ Array.from(row.note).length > 10 ? '…' : '' }}</span>
                    <span class="w-0 min-w-full truncate">{{ row.note }}</span>
                  </span>
                </td>
                <td>{{ colorDescription(row) }}</td>
                <td class="text-right whitespace-nowrap">{{ formatMaterialPrice(itemFor(row.materialItemId)?.price) }}</td>
              </template>
              <td v-show="showsEditor(row, index)" class="cover-strip-editor" :colspan="editing === index ? 4 : 3">
                <div class="flex flex-col gap-4">
                  <p v-if="row.unavailable" role="alert">{{ calc.coverStripDescriptions.value[index] ?? `Нащельник #${row.materialItemId}` }}. Сохранённый материал или цвет недоступен. Замените выбор.</p>
                  <div v-if="row.requiresColorConfirmation" role="status" class="flex flex-col items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                    <p>Изменились высота проёма или цвет каркаса. Проверьте параметры нащельника.</p>
                    <B24Button label="Подтвердить нащельник" color="air-secondary" size="sm" :disabled="pendingSaves > 0 || (editing !== null && editing !== index) || row.unavailable || !calc.coverStripFrameColor.value" @click="confirmColor(index)" />
                  </div>
                  <div class="cover-strip-fields grid gap-4">
                    <div class="flex min-w-0 flex-col gap-2">
                      <label :for="`cover-strip-material-${index}`" class="font-semibold wicket-field-heading">Материал</label>
                      <B24SelectMenu :b24ui="selectMenuUi" :content="{ align: 'start' }"
                        :id="`cover-strip-material-${index}`" class="w-full bg-white" data-material :disabled="editing !== null && (editing !== index || pendingSaves > 0)"
                        :model-value="row.materialItemId ?? undefined" :items="materialOptions" value-key="id"
                        placeholder="Выберите материал" @update:model-value="materialChanged(index, $event)"
                      />
                      <p v-if="submitted && row.materialItemId === null" role="alert" class="text-sm text-red-600">Выберите материал</p>
                    </div>
                    <div v-for="definition in itemFor(row.materialItemId)?.orderParameters.filter(def => def.code === 'color' && def.dataType === 'color') ?? []" :key="definition.attributeId" class="flex flex-col gap-2">
                      <label :for="`cover-strip-color-${index}-${definition.attributeId}`" class="font-semibold wicket-field-heading">{{ definition.name }}</label>
                      <ColorSelectMenu
                        :id="`cover-strip-color-${index}-${definition.attributeId}`" class="w-full bg-white" data-color :disabled="editing !== null && (editing !== index || pendingSaves > 0)"
                        :model-value="row.parameters.find(p => p.attributeId === definition.attributeId)?.colorId ?? undefined"
                        :items="definition.values" value-key="id" placeholder="Выберите цвет"
                        @update:model-value="colorChanged(index, definition.attributeId, $event)"
                      />
                      <p v-if="submitted && !row.parameters.some(parameter => parameter.attributeId === definition.attributeId && parameter.colorId)" role="alert" class="text-sm text-red-600">Выберите цвет</p>
                    </div>
                  </div>
                  <label class="flex flex-col gap-2">
                    <span class="font-semibold wicket-field-heading">Примечание</span>
                    <textarea v-model="row.note" data-note :name="`cover-strip-note-${index + 1}`"
                      rows="1" :disabled="editing !== null && (editing !== index || pendingSaves > 0)" :maxlength="COVER_STRIP_NOTE_MAX_LENGTH"
                      placeholder="Укажите особенности установки этого нащельника" class="w-full resize-y rounded border border-gray-300 bg-white px-3 py-2"
                      @input="revision++" @change="changed" />
                  </label>
                  <p v-if="editing === index && error && !structuralValidation" role="alert" class="text-sm text-red-600">{{ error }}</p>
                  <div v-if="editing === index" class="flex flex-wrap justify-center gap-2">
                    <B24Button label="Сохранить" color="air-primary" size="sm"
                      :disabled="pendingSaves > 0 || !!structuralValidation" @click="saveEdit" />
                    <B24Button label="Отмена" color="air-secondary" size="sm"
                      :disabled="pendingSaves > 0" @click="cancelEdit" />
                  </div>
                </div>
              </td>
              <td v-if="editing !== index" class="text-right">
                <B24DropdownMenu :disabled="editing !== null || pendingSaves > 0" :items="rowActions(row, index)" :content="{ align: 'end' }"
                  :b24ui="{
                    content: 'z-[1100] min-w-56 rounded-lg border border-gray-200 bg-white p-1 shadow-lg',
                    group: 'p-0',
                    separator: 'my-1 h-px bg-gray-300',
                    item: 'rounded px-3 py-2 text-sm',
                  }">
                  <button type="button" :aria-label="`Действия нащельника ${index + 1}`"
                    class="cursor-pointer rounded border border-gray-300 px-2.5 py-1.5 text-lg leading-none text-gray-700 hover:bg-gray-50">⋯</button>
                </B24DropdownMenu>
              </td>
            </tr>
          </tbody>
        </table>
        <p v-if="rows.length && rows.every(row => itemFor(row.materialItemId))" class="px-4 py-3 text-right">
          Сумма нащельников <strong>{{ formatMaterialPrice(total) }}</strong>
        </p>
      </div>
    </template>
  </div>
</template>

<style scoped>
.cover-strip-editor {
  background-color: #edf0f2;
}

.cover-strip-note {
  display: grid;
  grid-template-columns: minmax(min-content, min(24vw, 22rem));
}

.cover-strip-note > span {
  grid-area: 1 / 1;
}

.cover-strip-fields {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 20rem), 1fr));
}
</style>
