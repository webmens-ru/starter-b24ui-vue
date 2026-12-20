<script setup lang="ts">
import { useWicketStepDraft } from './wicketStepDraft'
import { formatMaterialPrice } from './shared/materialPrice'
import { ref, computed, onMounted } from 'vue'
import MaterialFilterMenu from './shared/MaterialFilterMenu.vue'
import MaterialSortHeader from './shared/MaterialSortHeader.vue'
import { numericMaterialValue, useMaterialTableSort } from './shared/materialTableSort'
import './shared/catalogTable.css'
import { useCalculation } from '../../composables/useCalculation'
import { saveWicketData, recalculate } from '../../app/api/wicket'
import type { LockSetListItem } from '../../app/api/wicket'
import { useWicketLockCatalogStore } from '../../stores/wicket/wicketLockCatalogStore'
import ImageViewer from './ImageViewer.vue'

const emit = defineEmits<{
  (e: 'next'): void
  (e: 'back'): void
}>()

const calc = useCalculation()
const lockCatalog = useWicketLockCatalogStore()

const lockItems = ref<LockSetListItem[]>([])
const loading = ref(true)
const saving = ref(false)
const selectionError = ref('')
const filteredLockIds = ref<string[]>([])
/** Выбранный комплект замка (id из get-list) */
const selectedLockId = ref<number | null>(null)
const expandedLockId = ref<number | null>(null)
const draft = useWicketStepDraft({ orderId: calc.orderId.value || calc.number.value || 0, productRowId: calc.productRowId.value, modelId: calc.modelId.value }, 'page_lock_type', { selectedLockId })
const lockPhotos = computed(() => new Map(lockItems.value.map(lock => [
  lock.id,
  [...new Set([...(lock.imageUrls ?? []), ...(lock.components ?? []).flatMap(component => component.imageUrls ?? [])])],
])))
const showPrices = computed(() => lockItems.value.some(lock => lock.price !== undefined))
const lockFilterOptions = computed(() => lockItems.value.map(lock => ({
  id: String(lock.id),
  name: lock.marking,
})))
const filteredLocks = computed(() => {
  const selectedIds = new Set(filteredLockIds.value)
  return selectedIds.size ? lockItems.value.filter(lock => selectedIds.has(String(lock.id))) : lockItems.value
})
const { sortDirection, sortedRows, sortBy } = useMaterialTableSort(() => filteredLocks.value, [
  { code: 'price', label: 'Цена комплекта', value: lock => numericMaterialValue(lock.price) },
])

const selectedLock = computed(() =>
  lockItems.value.find(lock => lock.id === selectedLockId.value) ?? null,
)

function chooseLock(lockId: number): void {
  if (saving.value) return
  selectionError.value = ''
  selectedLockId.value = lockId
}

function selectLock(lockId: number, event: Event): void {
  const checkbox = event.currentTarget as HTMLInputElement
  checkbox.checked = true
  chooseLock(lockId)
}

function syncSelectionToCalc() {
  calc.lockSetId.value = selectedLockId.value
  calc.typeLock.value = selectedLock.value?.marking ?? ''
  calc.lockPenId.value = null
  calc.lockPenMaterialItemId.value = null
  calc.lockPenColorId.value = null
  calc.lockPenColor.value = ''
}

function updateLockBlock() {
  calc.rebuildLockSummaryBlock()
}

async function loadLocks() {
  loading.value = true
  try {
    lockItems.value = await lockCatalog.load(Number(calc.modelId.value))
  } catch (e) {
    console.warn('getLocks:', e)
    lockItems.value = []
  } finally {
    loading.value = false
  }
}

function inferSavedLockSetId(): number | null {
  if (calc.lockSetId.value != null && lockItems.value.some(lock => lock.id === calc.lockSetId.value)) {
    return calc.lockSetId.value
  }
  return null
}

async function save(): Promise<boolean> {
  saving.value = true
  const previous = {
    lockSetId: calc.lockSetId.value,
    typeLock: calc.typeLock.value,
    lockPenMaterialItemId: calc.lockPenMaterialItemId.value,
    lockPenId: calc.lockPenId.value,
    lockPenColorId: calc.lockPenColorId.value,
    lockPenColor: calc.lockPenColor.value,
  }
  syncSelectionToCalc()
  updateLockBlock()

  try {
    await saveWicketData({
      ...calc.getBaseSavePayload(),
      lockSetId: calc.lockSetId.value,
      providesLock: calc.providesLock.value || null,
      lockInstaller: calc.lockInstaller.value || null,
      lockPenId: calc.lockPenId.value,
      lockPenMaterialItemId: calc.lockPenMaterialItemId.value,
      lockPenColorId: calc.lockPenColorId.value,
    })
  } catch (e) {
    calc.lockSetId.value = previous.lockSetId
    calc.typeLock.value = previous.typeLock
    calc.lockPenMaterialItemId.value = previous.lockPenMaterialItemId
    calc.lockPenId.value = previous.lockPenId
    calc.lockPenColorId.value = previous.lockPenColorId
    calc.lockPenColor.value = previous.lockPenColor
    updateLockBlock()
    selectionError.value = 'Не удалось сохранить комплект замка. Повторите попытку.'
    console.warn('saveWicketData:', e)
    return false
  } finally {
    saving.value = false
  }

  if (calc.priceRetail.value) {
    try {
      const result = await recalculate({
        orderId:     Number(calc.number.value),
        productRowId: calc.getCurrentProductRowContext().productRowId,
        productType: calc.productType.value,
        model:        calc.model.value,
        modelId:     calc.modelId.value,
      })
      calc.updatePriceBlock(result.priceDealer, result.priceRetail)
    } catch (e) {
      console.warn('recalculate:', e)
    }
  }
  return true
}

function validateBeforeLeave(direction?: 'back' | 'forward'): boolean {
  if (direction === 'back') return true
  if (loading.value || saving.value) return false
  if (selectedLock.value) return direction !== 'forward' || !draft.hasChanges()
  selectionError.value = 'Выберите комплект замка.'
  return false
}

async function next(): Promise<void> {
  if (!validateBeforeLeave()) return
  const values = draft.snapshot()
  if (draft.hasChanges() && !await save()) return
  draft.confirmed(values)
  if (!draft.hasChanges()) emit('next')
}

defineExpose({ validateBeforeLeave })

onMounted(async () => {
  calc.setActivePage('page_lock_type')
  await loadLocks()
  const savedLockSetId = inferSavedLockSetId()
  const savedLock = lockItems.value.find(lock => lock.id === savedLockSetId)
  if (savedLock) {
    calc.lockSetId.value = savedLockSetId
    selectedLockId.value = savedLockSetId
    calc.typeLock.value = savedLock.marking
    if (calc.lockPenMaterialItemId.value == null) {
      calc.lockPenId.value = null
      calc.lockPenColorId.value = null
      calc.lockPenColor.value = ''
    }
    updateLockBlock()
  }
  draft.restore()
})
</script>

<template>
  <div class="flex flex-col gap-6">

    <!-- Заголовок + кнопки -->
    <div class="sticky-header-fill sticky top-0 z-10 pb-2 bg-gray-50 border-b border-gray-200 flex items-center justify-between flex-wrap gap-2">
      <B24Button label="Назад" color="air-secondary" @click="emit('back')" />
      <span class="text-2xl font-bold flex-1 text-center">Комплект замка</span>
      <B24Button label="Далее" color="air-secondary" :disabled="(loading || saving) || !selectedLock" @click="next" />
    </div>

    <p v-if="selectionError || (!loading && !selectedLock)" role="alert" class="text-sm text-red-500">{{ selectionError || 'Выберите комплект замка.' }}</p>
    <div v-if="loading" role="status" class="py-4 text-center text-sm text-gray-600">Загрузка комплектов…</div>
    <p v-else-if="!lockItems.length" class="py-4 text-center text-sm text-gray-600">Нет доступных комплектов замка.</p>
    <template v-else>
      <MaterialFilterMenu v-model="filteredLockIds" label="Наименование"
        search-placeholder="Поиск по наименованию комплекта" :options="lockFilterOptions" />
      <div class="catalog-table-container">
        <table class="catalog-table">
          <thead>
            <tr>
              <th scope="col" class="catalog-table-choice">Выбрать</th>
              <th scope="col">Наименование</th>
              <th scope="col" class="lock-photo-column">Фото</th>
              <th scope="col">Комплектация</th>
              <MaterialSortHeader v-if="showPrices" code="price" label="Цена комплекта"
                class="whitespace-nowrap text-right" :direction="sortDirection" @sort="sortBy" />
            </tr>
          </thead>
          <tbody>
            <tr v-if="!sortedRows.length">
              <td :colspan="showPrices ? 5 : 4" class="py-4 text-center text-sm text-gray-600">Комплекты не найдены.</td>
            </tr>
            <template v-for="lock in sortedRows" :key="lock.id">
              <tr :data-lock-id="lock.id"
                class="catalog-table-hoverable"
                :class="{ selected: selectedLockId === lock.id }">
                <td class="catalog-table-choice">
                  <input type="checkbox" name="wicket-lock-set" :value="lock.id" :checked="selectedLockId === lock.id" :disabled="saving"
                    :aria-label="lock.marking" class="h-5 w-5 cursor-pointer accent-blue-600" @change="selectLock(lock.id, $event)" />
                </td>
                <td class="font-semibold">{{ lock.marking }}</td>
                <td class="lock-photo-column">
                  <ImageViewer v-if="lockPhotos.get(lock.id)?.length"
                    :title="lock.marking" :images="lockPhotos.get(lock.id) ?? []" enlarge compact />
                  <span v-else aria-label="Фото нет">—</span>
                </td>
                <td>
                  <button type="button" class="lock-composition-toggle"
                    :aria-expanded="expandedLockId === lock.id"
                    :aria-label="`Комплектация: ${lock.marking}, позиций: ${lock.components?.length ?? 0}`"
                    @click.stop="expandedLockId = expandedLockId === lock.id ? null : lock.id">
                    {{ lock.components?.length ?? 0 }}
                  </button>
                </td>
                <td v-if="showPrices" class="whitespace-nowrap text-right" :data-lock-price="lock.id">
                  {{ formatMaterialPrice(lock.price) }}
                </td>
              </tr>
              <tr v-if="expandedLockId === lock.id">
                <td :colspan="showPrices ? 5 : 4" class="bg-gray-50">
                  <ul v-if="lock.components?.length" class="list-disc space-y-1 pl-5">
                    <li v-for="component in lock.components" :key="component.id">{{ component.name }}</li>
                  </ul>
                  <span v-else>Состав комплекта не указан</span>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
    </template>


  </div>
</template>

<style scoped>
.lock-photo-column { width: 108px; }
.lock-composition-toggle {
  color: #155cbb;
  cursor: pointer;
  min-width: 32px;
  min-height: 32px;
  text-decoration: underline;
}
</style>
