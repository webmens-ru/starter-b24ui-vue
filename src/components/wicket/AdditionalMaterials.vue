<script setup lang="ts">
import './shared/catalogTable.css'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import {
  createWicketMaterial, deleteProductRow, listProductRows, updateProductRow,
  type ProductRowListResponse, type ProductRowSummary,
} from '../../app/api/productRows'
import {
  notifyWicketProductRowLockVersionAdvanced, rememberWicketProductRowLockVersion, runWicketProductRowLockMutation,
} from '../../app/api/wicketProductRowLockVersion'
import { useCalculation } from '../../composables/useCalculation'
import AddMaterialProductRow, { type StandaloneMaterialSubmission } from '../order/AddMaterialProductRow.vue'
import WicketMaterialsTable from '../order/WicketMaterialsTable.vue'
import { compositionPrice, formatOrderPrice } from '../order/orderPrice'
import { useWicketStepDraft } from './wicketStepDraft'

const emit = defineEmits<{ back: [] }>()
const calc = useCalculation()
const context = calc.getCurrentProductRowContext()
const result = ref<ProductRowListResponse | null>(null)
const loading = ref(false)
const busy = ref(false)
const adding = ref(false)
const editing = ref(false)
const error = ref('')
let mounted = true
type MaterialEdit =
  | { kind: 'add'; submission: StandaloneMaterialSubmission; key: string; name: string }
  | { kind: 'update'; rowId: number; lockVersion: number; quantity: number; note?: string; name: string }
  | { kind: 'delete'; rowId: number; lockVersion: number; name: string }

const serializedEdits = ref('[]')
const draft = useWicketStepDraft(context, 'page_additional_materials', { serializedEdits })
const edits = computed<MaterialEdit[]>(() => JSON.parse(serializedEdits.value))
function setEdits(value: MaterialEdit[]): void {
  serializedEdits.value = JSON.stringify(value)
}

const parent = computed(() => result.value?.productRows.find(row => row.id === context.productRowId))
const canAdd = computed(() => !loading.value && !busy.value && !error.value && !!parent.value
  && result.value?.orderWorkflow.canCreateProductRow === true
  && parent.value.allowedActions.includes('product_row.edit_configuration'))
const children = computed(() => (result.value?.productRows ?? []).filter(row =>
  row.parentProductRowId === context.productRowId && row.relationRole === 'wicket_material',
).sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id))
function hasStagedRowEdit(rowId: number): boolean {
  return edits.value.some(edit => edit.kind !== 'add' && edit.rowId === rowId)
}
const materials = computed(() => children.value.map(productRow => ({
  productRow, disabled: adding.value || busy.value || loading.value || !!error.value || hasStagedRowEdit(productRow.id),
})))
const retailTotal = computed(() => {
  const rows = children.value
  if (rows.length === 0 || !rows.every(row => row.isActual)) return null
  return formatOrderPrice(compositionPrice(rows, 'retailTotalPrice'))
})

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const response = await listProductRows(context.orderId)
    if (!mounted) return
    result.value = response
    if (!parent.value) {
      error.value = 'Позиция калитки недоступна.'
      return
    }
    const activeIds = new Set(children.value.map(row => row.id))
    setEdits(edits.value.filter(edit => edit.kind !== 'delete' || activeIds.has(edit.rowId)))
  } catch {
    if (mounted) error.value = 'Не удалось загрузить материалы калитки.'
  } finally {
    if (mounted) loading.value = false
  }
}

function addMaterial(submission: StandaloneMaterialSubmission, name?: string): void {
  if (!canAdd.value || context.productRowId == null) return
  const key = globalThis.crypto?.randomUUID?.() ?? `wicket-${Date.now()}-${Math.random().toString(16).slice(2)}`
  setEdits([...edits.value, { kind: 'add', submission, key, name: name ?? `Материал №${submission.materialItemId}` }])
  adding.value = false
  void persistEdits(edits.value.length - 1)
}

function updateQuantity(row: ProductRowSummary, quantity: number, materialNote?: string): void {
  if (busy.value || hasStagedRowEdit(row.id)) return
  setEdits([...edits.value, {
    kind: 'update', rowId: row.id, lockVersion: row.lockVersion, name: row.name,
    quantity, ...(materialNote === undefined ? {} : { note: materialNote }),
  }])
  void persistEdits(edits.value.length - 1)
}

function remove(row: ProductRowSummary): void {
  if (busy.value || hasStagedRowEdit(row.id)) return
  setEdits([...edits.value, { kind: 'delete', rowId: row.id, lockVersion: row.lockVersion, name: row.name }])
  void persistEdits(edits.value.length - 1)
}

function retryEdit(index: number): void {
  if (busy.value || loading.value || adding.value || editing.value) return
  const edit = edits.value[index]
  if (!edit) return
  if (edit.kind === 'delete') {
    const row = children.value.find(row => row.id === edit.rowId)
    if (!row?.allowedActions.includes('product_row.delete')) {
      error.value = 'Материал больше недоступен для удаления. Обновите список.'
      return
    }
    setEdits(edits.value.map((queued, position) => position === index ? { ...edit, lockVersion: row.lockVersion } : queued))
  }
  void persistEdits(index)
}

function discardEdit(index: number): void {
  if (busy.value) return
  setEdits(edits.value.filter((_, position) => position !== index))
}

function hasUnconfirmedChanges(): boolean {
  return edits.value.length > 0 || adding.value || editing.value
}

async function persistEdits(index?: number): Promise<boolean> {
  const productRowId = context.productRowId
  if (busy.value || loading.value || (index === undefined && (adding.value || editing.value)) || !mounted || productRowId == null) return false
  if (!edits.value.length) return true
  busy.value = true
  let deleting = false
  error.value = ''
  try {
    while (edits.value.length && mounted) {
      const position = index ?? 0
      const edit = edits.value[position]
      if (!edit) break
      deleting = edit.kind === 'delete'
      const remaining = edits.value.filter((_, offset) => offset !== position)
      await runWicketProductRowLockMutation(context, async version => {
        if (edit.kind === 'add') {
          const { materialItemId, quantity, materialNote } = edit.submission
          const parameters = [...edit.submission.parameters].sort((a, b) => a.attributeId - b.attributeId)
          await createWicketMaterial({
            orderId: context.orderId, productRowId, lockVersion: version, materialItemId, quantity, parameters,
            idempotencyKey: edit.key, ...(materialNote === undefined ? {} : { materialNote }),
          })
        } else {
          const target = { orderId: context.orderId, productRowId: edit.rowId, lockVersion: edit.lockVersion }
          if (edit.kind === 'update') {
            await updateProductRow({
              ...target, quantity: edit.quantity, ...(edit.note === undefined ? {} : { materialNote: edit.note }),
            })
          } else {
            await deleteProductRow(target)
          }
        }
        // Each acknowledged material mutation advances its parent version once.
        rememberWicketProductRowLockVersion(context, version + 1)
        notifyWicketProductRowLockVersionAdvanced(context, version, version + 1)
      }, { silent: deleting })
      // Remove only the acknowledged operation so a retry never repeats completed work.
      setEdits(remaining)
      if (index !== undefined) break
    }
    if (!mounted) return false
    await load()
    return !error.value
  } catch {
    if (mounted) {
      await load()
      if (!error.value && (!deleting || edits.value.some(edit => edit.kind === 'delete'))) {
        error.value = deleting ? 'Не удалось удалить материал. Повторите удаление.'
          : 'Не удалось сохранить изменение материалов. Повторите сохранение.'
      }
    }
    return false
  } finally {
    if (mounted) busy.value = false
  }
}

function validateBeforeLeave(direction?: 'back' | 'forward'): boolean {
  return !busy.value && (direction !== 'forward' || !hasUnconfirmedChanges())
}
defineExpose({ validateBeforeLeave, hasUnconfirmedChanges, confirmForCalculation: () => persistEdits() })

onMounted(() => {
  draft.restore()
  void load()
})
onUnmounted(() => { mounted = false })
</script>

<template>
  <div class="flex flex-col gap-4">
    <div class="sticky-header-fill sticky top-0 z-10 grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-b border-gray-200 bg-gray-50 pb-2">
      <B24Button label="Назад" color="air-secondary" class="justify-self-start" :disabled="busy" @click="emit('back')" />
      <h2 class="text-center text-xl font-bold sm:text-2xl">Дополнительные материалы</h2>
    </div>

    <B24Button v-if="canAdd && !adding" label="Добавить материал" color="air-primary" class="self-start" :disabled="editing" @click="adding = true" />
    <p v-if="loading" role="status">Загрузка материалов…</p>
    <div v-if="error" class="flex flex-wrap items-center gap-2">
      <p role="alert" class="text-red-600">{{ error }}</p>
      <B24Button label="Обновить список" color="air-secondary" :disabled="loading || busy" @click="load" />
    </div>
    <ul v-if="edits.length" aria-label="Изменения материалов к расчёту" class="grid gap-1">
      <li v-for="(edit, index) in edits" :key="index" class="flex items-center justify-between gap-2">
        <span>{{ edit.kind === 'delete' ? 'Удалить' : edit.kind === 'update' ? 'Изменить' : 'Добавить' }}
          {{ edit.name }}<template v-if="edit.kind !== 'delete'"> · {{ edit.kind === 'add' ? edit.submission.quantity : edit.quantity }} шт.</template>
        </span>
        <div class="flex gap-2">
          <B24Button :label="edit.kind === 'delete' ? 'Повторить удаление' : 'Повторить сохранение'" color="air-primary"
            :disabled="busy || loading || adding || editing" @click="retryEdit(index)" />
          <B24Button label="Отменить" color="air-secondary" :disabled="busy" @click="discardEdit(index)" />
        </div>
      </li>
    </ul>
    <div v-if="parent" class="catalog-table-container additional-materials-table">
      <WicketMaterialsTable presentation="wizard" stage-edits :product-row-id="parent.id" :materials="materials" @update-quantity="updateQuantity" @delete="remove" @editing="editing = $event">
        <template v-if="adding" #addMaterial>
          <AddMaterialProductRow inline include-material-name :order-id="context.orderId" :wicket-model-id="Number(context.modelId)"
            :disabled="!canAdd" @submit="addMaterial" @close="adding = false" />
        </template>
      </WicketMaterialsTable>
      <div v-if="retailTotal !== null" class="px-4 py-3 text-right">
        <p class="font-semibold">Сумма дополнительных материалов <strong class="whitespace-nowrap">{{ retailTotal }}</strong></p>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* Allow the row action menu to extend beyond the last row. */
.additional-materials-table { overflow: visible; }
</style>
