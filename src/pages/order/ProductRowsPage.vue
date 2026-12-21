<script setup lang="ts">
import axios from 'axios'
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { compositionPrice } from '../../components/order/orderPrice'
import { useRoute } from 'vue-router'

import {
  calculateProductRow,
  copyProductRow,
  createStandaloneProductRows,
  createWicketMaterial,
  deleteProductRow,
  listProductRows,
  reorderProductRows,
  transitionProductRow,
  transitionOrder,
  updateProductRow,
  type ProductRowListResponse,
  type ProductRowMutationResponse,
  type ProductRowSummary,
  type UpdateProductRowPayload,
} from '../../app/api/productRows'
import ProductRowTableRows from '../../components/order/ProductRowTableRows.vue'
import AddMaterialProductRow, { type StandaloneMaterialSubmission } from '../../components/order/AddMaterialProductRow.vue'
import OrderTotals from '../../components/order/OrderTotals.vue'
import { parsePositiveDecimalId } from '../../app/positiveDecimalId'

const route = useRoute()

const result = ref<ProductRowListResponse | null>(null)
const loading = ref(true)
const errorMessage = ref<string | null>(null)
const noticeMessage = ref<string | null>(null)
const busyProductRowIds = ref<Set<number>>(new Set())
const reorderBusy = ref(false)
const orderTransitionBusy = ref(false)
const loadFailed = ref(false)
const staleView = ref(false)
const addProductButton = ref<HTMLButtonElement | null>(null)
const addMaterialButton = ref<HTMLButtonElement | null>(null)
const pageMain = ref<HTMLElement | null>(null)
const addMaterialOpen = ref(false)
const materialTarget = ref<ProductRowSummary | null>(null)
const addMaterialBusy = ref(false)
let latestLoadId = 0
let routeGeneration = 0
let pendingStandaloneRequest: { fingerprint: string, idempotencyKey: string } | null = null

const orderIdParam = computed(() => String(route.params.orderId ?? ''))
const orderId = computed(() => {
  const parsed = parsePositiveDecimalId(orderIdParam.value)
  return parsed.kind === 'valid' ? parsed.value : Number.NaN
})
const embeddedInOrderCard = computed(() => isOrderCardEmbedded(window._PARAMS_?.placementOptions?.params))
const canReorder = computed(() => {
  const roots = groupedProductRows.value.roots
  return roots.length > 1
    && roots.every(productRow => productRow.allowedActions.includes('product_row.reorder'))
})

interface GroupedProductRows {
  roots: ProductRowSummary[]
  groups: Array<{
    root: ProductRowSummary
    children: ProductRowSummary[]
    compositionTotals?: { dealer: number | null, retail: number | null }
  }>
}

const groupedProductRows = computed<GroupedProductRows>(() => {
  const productRows = result.value?.productRows ?? []
  const rootIds = new Set(productRows.filter(row => row.parentProductRowId === null).map(row => row.id))
  const roots = [...productRows]
    .filter(row => row.parentProductRowId === null || !rootIds.has(row.parentProductRowId))
    .sort((left, right) => left.sortOrder - right.sortOrder || left.id - right.id)
  const childrenByParentId = new Map<number, ProductRowSummary[]>()
  for (const productRow of productRows) {
    if (productRow.parentProductRowId === null || !rootIds.has(productRow.parentProductRowId)) continue
    const children = childrenByParentId.get(productRow.parentProductRowId) ?? []
    children.push(productRow)
    childrenByParentId.set(productRow.parentProductRowId, children)
  }
  const groups: GroupedProductRows['groups'] = []
  for (const root of roots) {
    const children = [...(childrenByParentId.get(root.id) ?? [])].sort(
      (left, right) => left.sortOrder - right.sortOrder || left.id - right.id,
    )
    const compositionRows = [root, ...children]
    const compositionTotals = children.some(child => child.relationRole === 'wicket_material')
      && root.status.code !== 'cancelled' && compositionRows.every(row => row.isActual)
      ? {
          dealer: compositionPrice(compositionRows, 'dealerTotalPrice'),
          retail: compositionPrice(compositionRows, 'retailTotalPrice'),
        }
      : undefined
    groups.push({ root, children, compositionTotals })
  }
  return { roots, groups }
})

function presentationProductRow(productRow: ProductRowSummary): ProductRowSummary {
  if (productRow.parentProductRowId === null && productRow.rowKind === 'product') return productRow
  const prefix = productRow.rowKind === 'service' ? 'Услуга' : 'Комплектующее'
  return {
    ...productRow,
    name: `${prefix}: ${productRow.name}`,
    allowedActions: productRow.parentProductRowId === null
      ? productRow.allowedActions.filter(action => action !== 'product_row.edit_configuration' && action !== 'product_row.calculate')
      : productRow.allowedActions.filter(action => ![
          'product_row.edit_configuration',
          'product_row.calculate',
          'product_row.reorder',
        ].includes(action)),
  }
}

function isOrderCardEmbedded(params: { orderCardEmbedded?: boolean } | undefined): boolean {
  return params?.orderCardEmbedded === true
}

function isSameOriginProductRowUrl(url: unknown, expectedOrderId: number): url is string {
  if (
    typeof url !== 'string'
    || !url.startsWith('/')
    || url.startsWith('//')
    || url.startsWith('/\\')
  ) return false

  const parsed = new URL(url, window.location.origin)
  return parsed.origin === window.location.origin && parsed.searchParams.get('id') === String(expectedOrderId)
}

function navigateTop(url: string): void {
  const testNavigateTop = window.__productRowsNavigateTop__
  if (testNavigateTop) {
    testNavigateTop(url)
    return
  }
  window.top?.location.assign(url)
}

function costDetailsUrl(productRowId: number): string | undefined {
  if (!Number.isSafeInteger(productRowId) || productRowId <= 0) return undefined
  const template = window._PARAMS_?.placementOptions?.params?.productRowCostDetailsUrlTemplate
  if (typeof template !== 'string' || (template.match(/\{productRowId\}/g) ?? []).length !== 1) return undefined
  if (!template.startsWith('/') || template.startsWith('//') || template.startsWith('/\\')) return undefined

  const url = template.replace('{productRowId}', String(productRowId))
  let parsed: URL
  try {
    parsed = new URL(url, window.location.origin)
  } catch {
    return undefined
  }
  const orderIds = parsed.searchParams.getAll('order_id')
  const productRowIds = parsed.searchParams.getAll('productRowId')
  if (
    parsed.origin !== window.location.origin
    || orderIds.length !== 1
    || orderIds[0] !== String(orderId.value)
    || productRowIds.length !== 1
    || productRowIds[0] !== String(productRowId)
  ) return undefined

  return url
}

function productRowPdfUrl(productRow: ProductRowSummary): string | undefined {
  return productRowDocumentUrl(productRow, window._PARAMS_?.placementOptions?.params?.productRowPdfUrlTemplate, true)
}

function productRowGeometryUrl(productRow: ProductRowSummary): string | undefined {
  return productRowDocumentUrl(productRow, window._PARAMS_?.placementOptions?.params?.productRowGeometryUrlTemplate)
}

function productRowTechnicalSpecificationUrl(productRow: ProductRowSummary): string | undefined {
  return productRowDocumentUrl(productRow, window._PARAMS_?.placementOptions?.params?.productRowTechnicalSpecificationUrlTemplate)
}

function productRowDocumentUrl(productRow: ProductRowSummary, template: unknown, allowMaterial = false): string | undefined {
  if (!Number.isSafeInteger(productRow.id) || productRow.id <= 0) return undefined
  const materialSnapshot = allowMaterial && (productRow.productType === 'material' || productRow.productType === 'service') && productRow.modelId === null
  if (!materialSnapshot && (productRow.productType !== 'wicket' || typeof productRow.modelId !== 'string' || !/^[1-9]\d*$/.test(productRow.modelId))) return undefined
  const modelId = materialSnapshot ? '' : productRow.modelId!

  if (
    typeof template !== 'string'
    || (template.match(/\{productRowId\}/g) ?? []).length !== 1
    || (template.match(/\{modelId\}/g) ?? []).length !== 1
    || !template.startsWith('/')
    || template.startsWith('//')
    || template.startsWith('/\\')
  ) return undefined

  const url = template
    .replace('{productRowId}', String(productRow.id))
    .replace('{modelId}', modelId)
  let parsed: URL
  try {
    parsed = new URL(url, window.location.origin)
  } catch {
    return undefined
  }
  const orderIds = parsed.searchParams.getAll('order_id')
  const productRowIds = parsed.searchParams.getAll('productRowId')
  const modelIds = parsed.searchParams.getAll('model_id')
  if (
    parsed.origin !== window.location.origin
    || orderIds.length !== 1
    || orderIds[0] !== String(orderId.value)
    || productRowIds.length !== 1
    || productRowIds[0] !== String(productRow.id)
    || modelIds.length !== 1
    || modelIds[0] !== modelId
  ) return undefined

  if (materialSnapshot) {
    parsed.searchParams.delete('model_id')
    return `${parsed.pathname}${parsed.search}${parsed.hash}`
  }
  return url
}

function productRowHtmlUrl(productRow: ProductRowSummary): string | undefined {
  const pdfUrl = productRowPdfUrl(productRow)
  if (!pdfUrl) return undefined

  const parsed = new URL(pdfUrl, window.location.origin)
  parsed.searchParams.set('format', 'html')

  return `${parsed.pathname}${parsed.search}${parsed.hash}`
}

function openCostDetails(productRow: ProductRowSummary): void {
  const url = costDetailsUrl(productRow.id)
  if (url) navigateTop(url)
}

function configurationNavigationError(): void {
  errorMessage.value = 'Ссылка на конфигуратор недоступна'
}

function navigateToConfiguration(url: unknown): void {
  if (!validOrderId() || !isSameOriginProductRowUrl(url, orderId.value)) {
    configurationNavigationError()
    return
  }
  navigateTop(url)
}

function validOrderId(): boolean {
  return Number.isInteger(orderId.value) && orderId.value > 0
}

function setBusy(productRowId: number, busy: boolean): void {
  const next = new Set(busyProductRowIds.value)
  if (busy) next.add(productRowId)
  else next.delete(productRowId)
  busyProductRowIds.value = next
}

function isConflict(error: unknown): boolean {
  return axios.isAxiosError(error) && error.response?.status === 409
}

function mutationMessage(_error: unknown): string {
  return 'Не удалось выполнить действие с товарной позицией'
}

type LoadResult = 'loaded' | 'failed' | 'stale'

async function loadProductRows(options: { preserveNotice?: boolean } = {}): Promise<LoadResult> {
  const loadId = ++latestLoadId
  const requestedOrderId = orderId.value
  if (!validOrderId()) {
    errorMessage.value = 'Некорректный номер заказа'
    loadFailed.value = false
    loading.value = false
    return 'failed'
  }
  loading.value = true
  errorMessage.value = null
  loadFailed.value = false
  if (!options.preserveNotice) noticeMessage.value = null
  try {
    const response = await listProductRows(requestedOrderId)
    if (loadId !== latestLoadId || orderId.value !== requestedOrderId) return 'stale'
    result.value = response
    staleView.value = false
    return 'loaded'
  } catch {
    if (loadId !== latestLoadId || orderId.value !== requestedOrderId) return 'stale'
    errorMessage.value = 'Не удалось загрузить состав заказа'
    loadFailed.value = true
    staleView.value = result.value !== null
    return 'failed'
  } finally {
    if (loadId === latestLoadId && orderId.value === requestedOrderId) loading.value = false
  }
}

function applyMutation(response: ProductRowMutationResponse): void {
  if (!result.value) return
  const index = result.value.productRows.findIndex(productRow => productRow.id === response.productRow.id)
  if (index >= 0) result.value.productRows.splice(index, 1, response.productRow)
  result.value.orderTotals = response.orderTotals
}

function isCurrentRoute(generation: number, mutationOrderId: number): boolean {
  return generation === routeGeneration && orderId.value === mutationOrderId
}

async function runLockedProductRowMutation(
  productRow: ProductRowSummary,
  operation: () => Promise<ProductRowMutationResponse>,
  options: { reload?: boolean } = {},
): Promise<void> {
  const generation = routeGeneration
  const mutationOrderId = orderId.value
  setBusy(productRow.id, true)
  errorMessage.value = null
  noticeMessage.value = null
  try {
    const response = await operation()
    if (!isCurrentRoute(generation, mutationOrderId)) return
    if (options.reload) {
      const refreshResult = await loadProductRows()
      if (refreshResult === 'failed' && isCurrentRoute(generation, mutationOrderId)) {
        errorMessage.value = 'Действие выполнено, но состав заказа не удалось обновить'
      }
    } else applyMutation(response)
  } catch (error) {
    if (!isCurrentRoute(generation, mutationOrderId)) return
    if (isConflict(error)) {
      noticeMessage.value = 'Товарная позиция уже была изменена другим пользователем'
      await loadProductRows({ preserveNotice: true })
    } else {
      errorMessage.value = mutationMessage(error)
    }
  } finally {
    if (isCurrentRoute(generation, mutationOrderId)) setBusy(productRow.id, false)
  }
}

async function runReloadingProductRowAction(
  productRow: ProductRowSummary,
  operation: () => Promise<unknown>,
): Promise<void> {
  const generation = routeGeneration
  const mutationOrderId = orderId.value
  setBusy(productRow.id, true)
  errorMessage.value = null
  noticeMessage.value = null
  try {
    await operation()
    if (!isCurrentRoute(generation, mutationOrderId)) return
    const refreshResult = await loadProductRows()
    if (refreshResult === 'failed' && isCurrentRoute(generation, mutationOrderId)) {
      errorMessage.value = 'Действие выполнено, но состав заказа не удалось обновить'
    }
  } catch (error) {
    if (!isCurrentRoute(generation, mutationOrderId)) return
    if (isConflict(error)) {
      noticeMessage.value = 'Товарная позиция уже была изменена другим пользователем'
      await loadProductRows({ preserveNotice: true })
    } else {
      errorMessage.value = mutationMessage(error)
    }
  } finally {
    if (isCurrentRoute(generation, mutationOrderId)) setBusy(productRow.id, false)
  }
}

function productRowEditUrl(productRow: ProductRowSummary): string | undefined {
  if (!validOrderId() || !Number.isSafeInteger(productRow.id) || productRow.id <= 0) return undefined
  const template = window._PARAMS_?.placementOptions?.params?.productRowUpdateUrlTemplate
  if (typeof template !== 'string' || (template.match(/\{productRowId\}/g) ?? []).length !== 1) return undefined

  const url = template.replace('{productRowId}', String(productRow.id))
  try {
    if (!isSameOriginProductRowUrl(url, orderId.value)) return undefined
    const params = new URL(url, window.location.origin).searchParams
    if (params.getAll('id').length !== 1
      || params.getAll('productRowId').length !== 1
      || params.get('productRowId') !== String(productRow.id)) return undefined
    return url
  } catch {
    return undefined
  }
}

function editProductRow(productRow: ProductRowSummary): void {
  navigateToConfiguration(productRowEditUrl(productRow))
}

async function copyProductRowAction(productRow: ProductRowSummary): Promise<void> {
  await runLockedProductRowMutation(productRow, () => copyProductRow({
    orderId: orderId.value,
    productRowId: productRow.id,
    lockVersion: productRow.lockVersion,
  }), { reload: true })
}

async function updateQuantity(productRow: ProductRowSummary, quantity: number, materialNote?: string): Promise<void> {
  await runLockedProductRowMutation(productRow, () => updateProductRow({
    orderId: orderId.value,
    productRowId: productRow.id,
    lockVersion: productRow.lockVersion,
    quantity,
    ...(materialNote === undefined ? {} : { materialNote }),
  }), { reload: productRow.parentProductRowId !== null })
}

async function updateAdjustment(
  productRow: ProductRowSummary,
  adjustment: Pick<
    UpdateProductRowPayload,
    'adjustmentType' | 'adjustmentValue' | 'adjustmentUnit'
  >,
): Promise<void> {
  await runLockedProductRowMutation(productRow, () => updateProductRow({
    orderId: orderId.value,
    productRowId: productRow.id,
    lockVersion: productRow.lockVersion,
    ...adjustment,
  }))
}

async function updateDeadline(productRow: ProductRowSummary, plannedCompletionAt: string | null): Promise<void> {
  await runLockedProductRowMutation(productRow, () => updateProductRow({
    orderId: orderId.value,
    productRowId: productRow.id,
    lockVersion: productRow.lockVersion,
    plannedCompletionAt,
  }))
}

async function recalculateProductRow(productRow: ProductRowSummary): Promise<void> {
  const modelId = productRow.modelId
  if (modelId === null) return
  await runReloadingProductRowAction(productRow, () => calculateProductRow({
    orderId: orderId.value,
    productRowId: productRow.id,
    modelId,
    lockVersion: productRow.lockVersion,
  }))
}

async function deleteProductRowAction(productRow: ProductRowSummary): Promise<void> {
  const generation = routeGeneration
  const mutationOrderId = orderId.value
  const originalIndex = result.value?.productRows.findIndex(row => row.id === productRow.id) ?? -1
  const deletingRowSelector = `[data-product-row="${productRow.id}"]`
  let shouldRestoreFocus = Boolean(document.activeElement?.closest(deletingRowSelector))
  const trackFocusOwnership = (event: FocusEvent): void => {
    const target = event.target
    if (!(target instanceof Element)) return
    if (target === document.body || target === document.documentElement) return
    if (!target.closest(deletingRowSelector)) shouldRestoreFocus = false
  }
  document.addEventListener('focusin', trackFocusOwnership)
  try {
    await runLockedProductRowMutation(productRow, () => deleteProductRow({
      orderId: orderId.value,
      productRowId: productRow.id,
      lockVersion: productRow.lockVersion,
    }), { reload: true })
  } finally {
    document.removeEventListener('focusin', trackFocusOwnership)
  }
  if (!isCurrentRoute(generation, mutationOrderId) || !result.value) return
  if (!shouldRestoreFocus) return
  if (result.value.productRows.some(row => row.id === productRow.id)) return

  const adjacentRow = result.value.productRows[Math.min(originalIndex, result.value.productRows.length - 1)]
  await nextTick()
  const target = adjacentRow
    ? pageMain.value?.querySelector<HTMLButtonElement>(`#product-row-actions-trigger-${adjacentRow.id}`)
    : addProductButton.value ?? pageMain.value
  target?.focus()
}

async function transitionProductRowAction(productRow: ProductRowSummary, toStatus: string): Promise<void> {
  const hasMaterials = groupedProductRows.value.groups.some(group => group.root.id === productRow.id && group.children.length > 0)
  await runLockedProductRowMutation(productRow, () => transitionProductRow({
    orderId: orderId.value,
    productRowId: productRow.id,
    toStatus,
    lockVersion: productRow.lockVersion,
  }), { reload: hasMaterials })
}

async function moveProductRow(productRow: ProductRowSummary, direction: -1 | 1): Promise<void> {
  if (!result.value || staleView.value || reorderBusy.value || !canReorder.value) return
  const generation = routeGeneration
  const mutationOrderId = orderId.value
  const index = groupedProductRows.value.roots.findIndex(root => root.id === productRow.id)
  if (index < 0) return
  const targetIndex = index + direction
  if (targetIndex < 0 || targetIndex >= groupedProductRows.value.roots.length) return

  const reorderedGroups = [...groupedProductRows.value.groups]
  const [movedGroup] = reorderedGroups.splice(index, 1)
  const moved = movedGroup?.root
  if (!moved) return
  reorderedGroups.splice(targetIndex, 0, movedGroup)
  errorMessage.value = null
  noticeMessage.value = null
  reorderBusy.value = true
  setBusy(moved.id, true)
  try {
    const response = await reorderProductRows({
      orderId: mutationOrderId,
      productRows: reorderedGroups.map(group => group.root).map(productRow => ({
        productRowId: productRow.id,
        lockVersion: productRow.lockVersion,
      })),
    })
    if (isCurrentRoute(generation, mutationOrderId) && result.value) {
      result.value = {
        ...result.value,
        productRows: response.productRows,
        orderTotals: response.orderTotals,
      }
    }
  } catch (error) {
    if (!isCurrentRoute(generation, mutationOrderId)) return
    if (isConflict(error)) {
      noticeMessage.value = 'Товарная позиция уже была изменена другим пользователем'
      await loadProductRows({ preserveNotice: true })
    } else {
      errorMessage.value = mutationMessage(error)
    }
  } finally {
    if (isCurrentRoute(generation, mutationOrderId)) {
      reorderBusy.value = false
      setBusy(moved.id, false)
    }
  }
}

function addProduct(): void {
  if (!validOrderId()) return
  navigateToConfiguration(window._PARAMS_?.placementOptions?.params?.productRowCreateUrl)
}

function openAddMaterial(): void {
  if (!validOrderId() || addMaterialBusy.value) return
  pendingStandaloneRequest = null
  materialTarget.value = null
  addMaterialOpen.value = true
}

function canAddWicketMaterial(row: ProductRowSummary): boolean {
  return result.value?.orderWorkflow.canCreateProductRow === true
    && row.productType === 'wicket' && row.rowKind === 'product' && row.parentProductRowId === null
    && parsePositiveDecimalId(row.modelId ?? '').kind === 'valid'
    && row.allowedActions.includes('product_row.edit_configuration')
}

function openAddWicketMaterial(row: ProductRowSummary): void {
  if (!validOrderId() || !canAddWicketMaterial(row) || addMaterialBusy.value) return
  pendingStandaloneRequest = null
  materialTarget.value = row
  addMaterialOpen.value = true
  void nextTick(() => pageMain.value?.querySelector<HTMLElement>('#add-material-title')?.focus())
}

async function closeAddMaterial(): Promise<void> {
  pendingStandaloneRequest = null
  const parentId = materialTarget.value?.id
  materialTarget.value = null
  addMaterialOpen.value = false
  await nextTick()
  if (parentId === undefined) addMaterialButton.value?.focus()
  else document.getElementById(`product-row-actions-trigger-${parentId}`)?.focus()
}

function standaloneRequestIdentity(
  submission: StandaloneMaterialSubmission,
  mutationOrderId: number,
  parentId: number | null,
): { fingerprint: string, idempotencyKey: string } {
  const fingerprint = JSON.stringify({
    orderId: mutationOrderId,
    parentId,
    materialItemId: submission.materialItemId,
    quantity: submission.quantity,
    materialNote: submission.materialNote,
    providedByManufacturer: !submission.customerOwned,
    installationRole: submission.installationRole,
    parameters: [...(submission.parameters ?? [])].sort((left, right) => left.attributeId - right.attributeId),
  })
  if (pendingStandaloneRequest?.fingerprint === fingerprint) return pendingStandaloneRequest
  const idempotencyKey = globalThis.crypto?.randomUUID?.()
    ?? `standalone-${Date.now()}-${Math.random().toString(16).slice(2)}`
  pendingStandaloneRequest = { fingerprint, idempotencyKey }

  return pendingStandaloneRequest
}

async function addMaterial(submission: StandaloneMaterialSubmission): Promise<void> {
  if (addMaterialBusy.value) return
  const target = materialTarget.value
  const generation = routeGeneration
  const mutationOrderId = orderId.value
  addMaterialBusy.value = true
  errorMessage.value = null
  noticeMessage.value = null
  try {
    if (!target && submission.customerOwned && submission.installationRole === null) {
      errorMessage.value = 'Для материала заказчика выберите установку'
      return
    }
    const request = standaloneRequestIdentity(submission, mutationOrderId, target?.id ?? null)
    const payload = {
      orderId: mutationOrderId,
      materialItemId: submission.materialItemId,
      quantity: submission.quantity,
      parameters: submission.parameters ?? [],
      idempotencyKey: request.idempotencyKey,
    }
    if (target) {
      await createWicketMaterial({
        ...payload, productRowId: target.id, lockVersion: target.lockVersion,
        ...(submission.materialNote === undefined ? {} : { materialNote: submission.materialNote }),
      })
    } else {
      await createStandaloneProductRows({
        ...payload, providedByManufacturer: !submission.customerOwned, installationRole: submission.installationRole,
      })
    }
    if (!isCurrentRoute(generation, mutationOrderId)) return
    if (pendingStandaloneRequest?.idempotencyKey === request.idempotencyKey) {
      pendingStandaloneRequest = null
    }
    const refreshResult = await loadProductRows()
    if (!isCurrentRoute(generation, mutationOrderId)) return
    if (refreshResult === 'failed') {
      errorMessage.value = 'Позиции созданы, но состав заказа не удалось обновить'
      await closeAddMaterial()
      return
    }
    await closeAddMaterial()
  } catch (error) {
    if (!isCurrentRoute(generation, mutationOrderId)) return
    if (isConflict(error)) {
      noticeMessage.value = 'Товарная позиция уже была изменена другим пользователем'
      await loadProductRows({ preserveNotice: true })
      if (isCurrentRoute(generation, mutationOrderId)) {
        await closeAddMaterial()
      }
    } else {
      errorMessage.value = mutationMessage(error)
    }
  } finally {
    if (isCurrentRoute(generation, mutationOrderId)) addMaterialBusy.value = false
  }
}

async function transitionOrderStatus(toStatus: string): Promise<void> {
  if (embeddedInOrderCard.value) return
  if (!result.value?.orderWorkflow.availableTransitions.includes(toStatus)) return
  const generation = routeGeneration
  const mutationOrderId = orderId.value
  orderTransitionBusy.value = true
  errorMessage.value = null
  noticeMessage.value = null
  try {
    await transitionOrder({ orderId: mutationOrderId, toStatus })
    if (!isCurrentRoute(generation, mutationOrderId)) return
    const refreshResult = await loadProductRows()
    if (refreshResult === 'failed' && isCurrentRoute(generation, mutationOrderId)) {
      errorMessage.value = 'Статус изменён, но состав заказа не удалось обновить'
    }
  } catch (error) {
    if (isCurrentRoute(generation, mutationOrderId)) errorMessage.value = mutationMessage(error)
  } finally {
    if (isCurrentRoute(generation, mutationOrderId)) orderTransitionBusy.value = false
  }
}

function orderTransitionLabel(code: string): string {
  return ({
    submitted_to_order: 'Оформить заказ',
    order_acceptance: 'Принять заказ',
    production: 'Передать в производство',
    ready: 'Заказ готов',
    shipped: 'Заказ отгружен',
    cancelled: 'Отменить заказ',
  } as Record<string, string>)[code] ?? code
}

onMounted(() => {
  void loadProductRows()
})

onUnmounted(() => {
  routeGeneration += 1
  latestLoadId += 1
})

watch(orderIdParam, () => {
  routeGeneration += 1
  pendingStandaloneRequest = null
  result.value = null
  errorMessage.value = null
  noticeMessage.value = null
  loadFailed.value = false
  staleView.value = false
  busyProductRowIds.value = new Set()
  reorderBusy.value = false
  orderTransitionBusy.value = false
  addMaterialOpen.value = false
  materialTarget.value = null
  addMaterialBusy.value = false
  void loadProductRows()
})
</script>

<template>
  <component :is="embeddedInOrderCard ? 'div' : 'B24App'">
    <component
      :is="embeddedInOrderCard ? 'div' : 'B24SidebarLayout'"
      v-bind="embeddedInOrderCard ? {} : { useLightContent: false, b24ui: { container: 'mt-0' } }"
    >
      <div :class="embeddedInOrderCard ? undefined : 'flex h-[calc(100vh-50px)] flex-col overflow-hidden bg-gray-50'">
        <header
          v-if="!embeddedInOrderCard"
          class="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-gray-200 bg-white px-4 py-3"
        >
          <div>
            <h1 class="text-2xl font-bold text-gray-800 sm:text-3xl">Заказ №{{ orderIdParam }}</h1>
            <p class="text-sm text-gray-500">Товарные позиции заказа</p>
          </div>
          <div
            v-if="result?.orderWorkflow.canCreateProductRow"
            data-product-row-add-actions
            class="flex gap-2"
          >
            <button
              ref="addProductButton"
              type="button"
              class="!rounded-[4px] bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
              :aria-label="`Добавить товарную позицию в заказ ${orderIdParam}`"
              @click="addProduct"
            >
              Добавить товарную позицию
            </button>
            <button
              ref="addMaterialButton"
              type="button"
              class="!rounded-[4px] border border-blue-600 px-4 py-2 font-medium text-blue-700 hover:bg-blue-50 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
              :aria-label="`Добавить материал в заказ ${orderIdParam}`"
              @click="openAddMaterial"
            >
              Добавить материал
            </button>
          </div>
        </header>

        <main ref="pageMain" tabindex="-1" :class="embeddedInOrderCard ? 'p-4' : 'flex-1 overflow-y-auto p-4'">
          <div class="mx-auto flex w-full max-w-[1152px] flex-col gap-4">
            <div
              v-if="embeddedInOrderCard && result?.orderWorkflow.canCreateProductRow"
              data-product-row-add-actions
              class="flex justify-end gap-2"
            >
              <button
                type="button"
                ref="addProductButton"
                class="!rounded-[4px] bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
                :aria-label="`Добавить товарную позицию в заказ ${orderIdParam}`"
                @click="addProduct"
              >
                Добавить товарную позицию
              </button>
              <button
                type="button"
                ref="addMaterialButton"
                class="!rounded-[4px] border border-blue-600 px-4 py-2 font-medium text-blue-700 hover:bg-blue-50 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
                :aria-label="`Добавить материал в заказ ${orderIdParam}`"
                @click="openAddMaterial"
              >
                Добавить материал
              </button>
            </div>

            <div
              v-if="noticeMessage"
              role="status"
              class="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-amber-800"
            >
              {{ noticeMessage }}
            </div>

            <div
              v-if="errorMessage"
              role="alert"
              class="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-700"
            >
              <p>{{ errorMessage }}</p>
              <button
                v-if="loadFailed"
                type="button"
                class="mt-2 rounded border border-red-300 px-3 py-1.5 text-sm hover:bg-red-100"
                aria-label="Повторить загрузку состава заказа"
                :disabled="loading"
                @click="loadProductRows()"
              >
                Повторить
              </button>
            </div>

            <div
              v-if="loading && !result"
              role="status"
              class="rounded-xl border border-gray-200 bg-white px-4 py-10 text-center text-gray-600"
            >
              Загрузка состава заказа…
            </div>

            <template v-else-if="result">
              <AddMaterialProductRow
                v-if="addMaterialOpen"
                :key="materialTarget?.id ?? 'standalone'"
                :order-id="orderId"
                :wicket-model-id="materialTarget ? Number(materialTarget.modelId) : undefined"
                :disabled="addMaterialBusy"
                @close="closeAddMaterial"
                @submit="addMaterial"
              />
              <div
                v-if="result.productRows.length === 0"
                class="rounded-xl border border-dashed border-gray-300 bg-white px-4 py-12 text-center"
              >
                <h2 class="text-lg font-semibold text-gray-800">В заказе пока нет товарных позиций</h2>
                <p class="mt-1 text-sm text-gray-500">Добавьте первую товарную позицию, чтобы начать конфигурацию.</p>
              </div>

              <div
                v-else
                data-product-rows-table
                role="table"
                aria-label="Товарные позиции заказа"
                class="grid gap-3"
              >
                <ProductRowTableRows
                  v-for="(group, index) in groupedProductRows.groups"
                  :key="group.root.id"
                  :product-row="presentationProductRow(group.root)"
                  :materials="group.root.productType === 'wicket' ? group.children.map(material => ({
                    productRow: presentationProductRow(material),
                    disabled: staleView || busyProductRowIds.has(material.id),
                  })) : undefined"
                  :can-add-material="canAddWicketMaterial(group.root)"
                  :composition-totals="group.compositionTotals"
                  :disabled="staleView || busyProductRowIds.has(group.root.id)"
                  :reorder-disabled="staleView || reorderBusy"
                  :edit-url="productRowEditUrl(group.root)"
                  :cost-details-url="costDetailsUrl(group.root.id)"
                  :pdf-url="staleView || busyProductRowIds.has(group.root.id) ? undefined : productRowPdfUrl(group.root)"
                  :geometry-url="staleView || busyProductRowIds.has(group.root.id) ? undefined : productRowGeometryUrl(group.root)"
                  :html-url="staleView || busyProductRowIds.has(group.root.id) ? undefined : productRowHtmlUrl(group.root)"
                  :technical-specification-url="staleView || busyProductRowIds.has(group.root.id) ? undefined : productRowTechnicalSpecificationUrl(group.root)"
                  :can-move-up="canReorder && index > 0"
                  :can-move-down="canReorder && index < groupedProductRows.roots.length - 1"
                  @edit="editProductRow"
                  @add-material="openAddWicketMaterial"
                  @copy="copyProductRowAction"
                  @open-cost-details="openCostDetails"
                  @update-quantity="updateQuantity"
                  @update-adjustment="updateAdjustment"
                  @update-deadline="updateDeadline"
                  @recalculate="recalculateProductRow"
                  @delete="deleteProductRowAction"
                  @transition="transitionProductRowAction"
                  @move="(_, direction) => moveProductRow(group.root, direction)"
                />
              </div>

              <OrderTotals :totals="result.orderTotals" />

              <div
                v-if="!embeddedInOrderCard && result.orderWorkflow.availableTransitions.length > 0"
                class="flex flex-wrap justify-end gap-2"
              >
                <button
                  v-for="target in result.orderWorkflow.availableTransitions"
                  :key="target"
                  type="button"
                  class="rounded-lg bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-40"
                  :aria-label="`Перевести заказ в статус ${target}`"
                  :disabled="staleView || orderTransitionBusy"
                  @click="transitionOrderStatus(target)"
                >
                  {{ orderTransitionLabel(target) }}
                </button>
              </div>
            </template>
          </div>
        </main>
      </div>
    </component>
  </component>
</template>
