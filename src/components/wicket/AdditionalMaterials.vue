<script setup lang="ts">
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

const props = defineProps<{ calculationTarget?: HTMLElement | null }>()
const emit = defineEmits<{ next: []; back: [] }>()
const calc = useCalculation()
const context = calc.getCurrentProductRowContext()
const result = ref<ProductRowListResponse | null>(null)
const loading = ref(false)
const busy = ref(false)
const adding = ref(false)
const error = ref('')
let mounted = true
let pendingAdd: { fingerprint: string; key: string } | null = null

const parent = computed(() => result.value?.productRows.find(row => row.id === context.productRowId))
const canAdd = computed(() => !loading.value && !busy.value && !error.value && !!parent.value
  && result.value?.orderWorkflow.canCreateProductRow === true
  && parent.value.allowedActions.includes('product_row.edit_configuration'))
const children = computed(() => (result.value?.productRows ?? []).filter(row =>
  row.parentProductRowId === context.productRowId && row.relationRole === 'wicket_material',
).sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id))
const materials = computed(() => children.value.map(productRow => ({
  productRow, disabled: busy.value || loading.value || !!error.value,
})))
const totals = computed(() => {
  const rows = children.value
  if (rows.length === 0 || !rows.every(row => row.isActual)) return null
  return {
    dealer: formatOrderPrice(compositionPrice(rows, 'dealerTotalPrice')),
    retail: formatOrderPrice(compositionPrice(rows, 'retailTotalPrice')),
  }
})

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const response = await listProductRows(context.orderId)
    if (!mounted) return
    result.value = response
    if (!parent.value) error.value = 'Позиция калитки недоступна.'
  } catch {
    if (mounted) error.value = 'Не удалось загрузить материалы калитки.'
  } finally {
    if (mounted) loading.value = false
  }
}

async function mutate(operation: (parentVersion: number) => Promise<unknown>, afterSave?: () => void): Promise<void> {
  if (busy.value || loading.value || !mounted) return
  busy.value = true
  error.value = ''
  try {
    await runWicketProductRowLockMutation(context, async version => {
      await operation(version)
      // Each successful material mutation advances its parent version once.
      rememberWicketProductRowLockVersion(context, version + 1)
      notifyWicketProductRowLockVersionAdvanced(context, version, version + 1)
    })
    if (!mounted) return
    afterSave?.()
    await load()
  } catch {
    if (mounted) error.value = 'Не удалось сохранить изменение материалов. Обновите список и повторите попытку.'
  } finally {
    if (mounted) busy.value = false
  }
}

function addMaterial(submission: StandaloneMaterialSubmission): void {
  if (!canAdd.value || context.productRowId == null) return
  const { materialItemId, quantity } = submission
  const parameters = [...submission.parameters].sort((a, b) => a.attributeId - b.attributeId)
  const fingerprint = JSON.stringify({ materialItemId, quantity, parameters })
  if (pendingAdd?.fingerprint !== fingerprint) {
    pendingAdd = { fingerprint, key: globalThis.crypto?.randomUUID?.() ?? `wicket-${Date.now()}-${Math.random().toString(16).slice(2)}` }
  }
  const idempotencyKey = pendingAdd.key
  const productRowId = context.productRowId
  void mutate(lockVersion => createWicketMaterial({
    orderId: context.orderId, productRowId, lockVersion, materialItemId, quantity, parameters, idempotencyKey,
  }), () => {
    pendingAdd = null
    adding.value = false
  })
}

function updateQuantity(row: ProductRowSummary, quantity: number): void {
  void mutate(() => updateProductRow({
    orderId: context.orderId, productRowId: row.id, lockVersion: row.lockVersion, quantity,
  }))
}

function remove(row: ProductRowSummary): void {
  void mutate(() => deleteProductRow({
    orderId: context.orderId, productRowId: row.id, lockVersion: row.lockVersion,
  }))
}

function validateBeforeLeave(): boolean {
  return !busy.value
}
defineExpose({ validateBeforeLeave })

onMounted(load)
onUnmounted(() => { mounted = false })
</script>

<template>
  <div class="flex flex-col gap-4">
    <div class="sticky-header-fill sticky top-0 z-10 grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-b border-gray-200 bg-gray-50 pb-2">
      <B24Button label="Назад" color="air-secondary" class="justify-self-start" :disabled="busy" @click="emit('back')" />
      <h2 class="text-center text-xl font-bold sm:text-2xl">Дополнительные материалы</h2>
    </div>

    <Teleport :to="props.calculationTarget ?? 'body'" :disabled="!props.calculationTarget">
      <B24Button label="К расчёту" color="air-primary"
        :class="props.calculationTarget ? 'w-full justify-center' : 'self-end'"
        :disabled="busy" @click="emit('next')" />
    </Teleport>
    <B24Button v-if="canAdd && !adding" label="Добавить материал" color="air-primary" class="self-start" @click="adding = true" />
    <p v-if="loading" role="status">Загрузка материалов…</p>
    <div v-if="error" class="flex flex-wrap items-center gap-2">
      <p role="alert" class="text-red-600">{{ error }}</p>
      <B24Button label="Обновить список" color="air-secondary" :disabled="loading || busy" @click="load" />
    </div>
    <AddMaterialProductRow v-if="adding" :order-id="context.orderId" :wicket-model-id="Number(context.modelId)"
      :wicket-name="parent?.name" :disabled="!canAdd"
      @submit="addMaterial" @close="adding = false" />
    <div v-if="parent" class="rounded-lg bg-white p-3">
      <WicketMaterialsTable :product-row-id="parent.id" :materials="materials" @update-quantity="updateQuantity" @delete="remove" />
      <div v-if="totals && (totals.dealer || totals.retail)" class="mt-3 border-t border-gray-200 pt-3 text-right">
        <p class="font-semibold">Сумма дополнительных материалов</p>
        <p v-if="totals.dealer">Дилерская цена <strong>{{ totals.dealer }}</strong></p>
        <p v-if="totals.retail">Розничная цена <strong>{{ totals.retail }}</strong></p>
      </div>
    </div>
  </div>
</template>
