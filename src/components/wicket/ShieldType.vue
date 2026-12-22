<script setup lang="ts">
import { formatMillimeters, millimeterInputValue, unchangedMillimeters } from '../../app/millimeterPresentation'
import { useWicketDrawingPreview } from './drawing/wicketDrawingPreview'
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'

declare const window: Window & { _HOSTNAME_: string }
import { useCalculation } from '../../composables/useCalculation'
import { getNets, saveWicketData, recalculate } from '../../app/api/wicket'
import { restoreShieldNetProvider } from './shieldNetProvider'
import { frameSubtypeCapabilities } from './frameSubtype'
import { frameSubtypeLabel, frameSubtypeOptions, isFrameSubtypeCode, type FrameSubtypeSelection } from '../../app/frameSubtypes'
import { parseOpeningOrientation } from './openingOrientation'
import { grilleSideLabel, grilleSideOptions, isGrilleSide, type GrilleSideSelection } from '../../app/grilleSides'
import { useWicketStepDraft } from './wicketStepDraft'
import { createStepLeaveAttempt } from './stepLeaveAttempt'

interface GrilleNetItem {
  id: number
  model: string
  title?: string
  imageUrl: string | null
  sizeA: number
  sizeB: number
  thickness: number
  price: number
}

const PLACEHOLDER_IMAGE = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120"%3E%3Crect fill="%23e5e7eb" width="120" height="120"/%3E%3Ctext x="60" y="65" text-anchor="middle" fill="%239ca3af" font-size="12" font-family="sans-serif"%3ENет фото%3C/text%3E%3C/svg%3E'

const emit = defineEmits<{
  (e: 'next'): void
  (e: 'back'): void
}>()

const calc = useCalculation()
const saving = ref(false)
const saveError = ref('')
const owner = calc.getCurrentProductRowContext()
let disposed = false
const isCurrent = () => !disposed && calc.orderId.value === owner.orderId && calc.productRowId.value === owner.productRowId && String(calc.modelId.value) === String(owner.modelId)
function geometrySnapshot(): string {
  const capabilities = frameSubtypeCapabilities(calc.shieldType.value)
  return JSON.stringify([calc.shieldType.value,
    capabilities.top ? Number(calc.heightTopPart.value) : 0,
    capabilities.lower ? Number(calc.heightLowerPart.value) : 0,
    capabilities.side ? Number(calc.widthSidePart.value) : 0,
    capabilities.side ? calc.grilleLocation.value : null])
}
let savedGeometry = geometrySnapshot()
onBeforeUnmount(() => { disposed = true })

const validationAttempted = ref(false)

// ─── Тип щита ────────────────────────────────────────────────────────────────
const shieldType = ref<FrameSubtypeSelection>('')

const providerOptions = [
  { value: 'executor', label: 'Сетка исполнителя стандартная' },
  { value: 'customExecutor', label: 'Сетка исполнителя нестандартная' },
  { value: 'customer', label: 'Сетка заказчика' },
  { value: '', label: 'Оставляем незаполненным' },
]

function validSideNetWidth(value: string | number, reference?: string | number): boolean {
  const width = Number(value)
  return (Number.isInteger(width) || unchangedMillimeters(value, reference)) && width > 0 && width <= MAX_SIDE_NET_WIDTH
}

const grilleLocationOptions = grilleSideOptions()

// Локальные refs для переключателя (надёжная реактивность в шаблоне)
const providerTop   = ref<string>('executor')
const providerLower = ref<string>('executor')
const providerSide  = ref<string>('executor')

const subtypeCapabilities = computed(() => frameSubtypeCapabilities(shieldType.value))
const showHeightTop   = computed(() => subtypeCapabilities.value.top)
const showHeightLower = computed(() => subtypeCapabilities.value.lower)
const showSidePart    = computed(() => subtypeCapabilities.value.side)

const isExecutorTop   = computed(() => providerTop.value === 'executor')
const isExecutorLower = computed(() => providerLower.value === 'executor')
const isExecutorSide  = computed(() => providerSide.value === 'executor')
const showInputTop    = computed(() => !isExecutorTop.value)
const showInputLower  = computed(() => !isExecutorLower.value)
const showInputSide   = computed(() => !isExecutorSide.value)
const activeNetProviders = computed(() => [
  showHeightTop.value ? providerTop.value : null,
  showHeightLower.value ? providerLower.value : null,
  showSidePart.value ? providerSide.value : null,
])
const hasCustomNet = computed(() => activeNetProviders.value.includes('customExecutor'))
const hasCustomerNet = computed(() => activeNetProviders.value.includes('customer'))
const showCustomerNetNote = computed(() => hasCustomNet.value || hasCustomerNet.value)
const netNotePlaceholder = computed(() => {
  if (hasCustomNet.value && hasCustomerNet.value) return 'Опишите отдельно нестандартную сетку исполнителя и сетку заказчика'
  if (hasCustomNet.value) return 'Укажите размер ячейки, толщину проволоки и особенности изготовления сетки'
  return 'Укажите размер ячейки, толщину проволоки или особенности сетки заказчика'
})
const customerNetNote = ref('')
const customerNetNoteInvalid = ref(false)

// ─── Размеры ─────────────────────────────────────────────────────────────────
const heightTopPart = ref<string | number>('')
const heightLowerPart = ref<string | number>('')
const widthSidePart = ref<string | number>('')

const MIN_NET_HEIGHT = 50
const MAX_NET_HEIGHT = 500
const MAX_SIDE_NET_WIDTH = 500
const netHeightRange = `${MIN_NET_HEIGHT}–${MAX_NET_HEIGHT} мм`

function enteredMillimeters(event: Event): number | string {
  const input = event.target as HTMLInputElement
  return input.value === '' ? '' : input.valueAsNumber
}

function validNetHeight(value: string | number, reference?: string | number): boolean {
  const height = Number(value)
  return (Number.isInteger(height) || unchangedMillimeters(value, reference)) && height >= MIN_NET_HEIGHT && height <= MAX_NET_HEIGHT
}

const grilleLocation   = ref<GrilleSideSelection>(null)

const netItems = ref<GrilleNetItem[]>([])
const horizontalNetItems = computed(() => netItems.value.filter(net => validNetHeight(net.sizeA, net.sizeA)))
const sideNetItems = computed(() => netItems.value.filter(net => validSideNetWidth(net.sizeA, net.sizeA)))
function catalogMeshWidth(id: number | null): number | undefined {
  return netItems.value.find(net => net.id === id)?.sizeA
}

const netsLoading = ref(false)
const netsLoadFailed = ref(false)
const assortmentSideGrilleNetId = ref<number | null>(null)
const errGrilleNet            = ref(false)
const assortmentHeightLowerNetId = ref<number | null>(null)
const errHeightLowerNet       = ref(false)
const assortmentHeightUpperNetId = ref<number | null>(null)
const errHeightUpperNet       = ref(false)

const missingUpperNet = computed(() => showHeightTop.value && isExecutorTop.value && !assortmentHeightUpperNetId.value)
const missingLowerNet = computed(() => showHeightLower.value && isExecutorLower.value && !assortmentHeightLowerNetId.value)
const missingSideNet = computed(() => showSidePart.value && isExecutorSide.value && !assortmentSideGrilleNetId.value)

// ─── Ошибки валидации ────────────────────────────────────────────────────────
const errHeightTop   = ref(false)
const errHeightLower = ref(false)
const errWidthSide   = ref(false)
const draft = useWicketStepDraft(owner, 'page3', {
  shieldType, heightTopPart, heightLowerPart, widthSidePart, grilleLocation, customerNetNote,
  providerTop, providerLower, providerSide,
  assortmentHeightUpperNetId, assortmentHeightLowerNetId, assortmentSideGrilleNetId,
})

// ─── Изображения щитов ───────────────────────────────────────────────────────
// g - горизонтально, v - вертикально; right→g, left→v
const panelOrientation = computed(() => {
  try {
    if (calc.openingOrientationProblem.value) return null
    return parseOpeningOrientation(calc.openingOrientation.value).hingeSide === 'right' ? 'g' : 'v'
  } catch {
    return null
  }
})

/** Общие схемы щита для всех моделей калитки. */
const sharedShieldImgBase = computed(() => {
  const hostRaw = typeof window !== 'undefined' ? window._HOSTNAME_ : ''
  const host = hostRaw ? String(hostRaw).replace(/\/$/, '') : 'https://test-lk.doorhan-krd.ru'
  return `${host}/img/wicket/type1`
})

const shieldOptions = computed(() => {
  const orient = panelOrientation.value
  const base = sharedShieldImgBase.value
  // z - замок, p - петля (только для Тип_4)
  const sidePreviewSuffix = grilleLocation.value === 'hinge' ? 'p' : 'z'
  return frameSubtypeOptions().map(option => ({ ...option,
    img: orient === null ? null : `${base}/w_${orient}_1.${option.imageIndex}${option.value === 'sideNet' ? `_${sidePreviewSuffix}` : ''}.png`,
  }))
})

// ─── Общий каталог сеток ─────────────────────────────────────────────────────
async function loadNets(): Promise<void> {
  netsLoading.value = true
  netsLoadFailed.value = false
  try {
    const res = await getNets()
    netItems.value = res.items
  } catch (e) {
    console.warn('getNets:', e)
    netsLoadFailed.value = true
  } finally {
    netsLoading.value = false
  }
}

function onGrilleNetSelect(net: GrilleNetItem) {
  errWidthSide.value = false
  widthSidePart.value = String(net.sizeA)
  assortmentSideGrilleNetId.value = net.id
  errGrilleNet.value = false
}

function onHeightLowerNetSelect(net: GrilleNetItem) {
  errHeightLower.value = false
  heightLowerPart.value = String(net.sizeA)
  assortmentHeightLowerNetId.value = net.id
  errHeightLowerNet.value = false
}

function onHeightUpperNetSelect(net: GrilleNetItem) {
  errHeightTop.value = false
  heightTopPart.value = String(net.sizeA)
  assortmentHeightUpperNetId.value = net.id
  errHeightUpperNet.value = false
}

function clearMeshNote() {
  customerNetNote.value = ''
  customerNetNoteInvalid.value = false
}

function onProviderTopChange() {
  clearMeshNote()
  heightTopPart.value = ''
  assortmentHeightUpperNetId.value = null
  errHeightTop.value = false
  errHeightUpperNet.value = false
}

function onProviderLowerChange() {
  clearMeshNote()
  heightLowerPart.value = ''
  assortmentHeightLowerNetId.value = null
  errHeightLower.value = false
  errHeightLowerNet.value = false
}

function onProviderSideChange() {
  clearMeshNote()
  widthSidePart.value = ''
  assortmentSideGrilleNetId.value = null
  errWidthSide.value = false
  errGrilleNet.value = false
}

// ─── Обработчики ─────────────────────────────────────────────────────────────
function onShieldTypeChange() {
  if (!showHeightTop.value) {
    providerTop.value = 'executor'
    heightTopPart.value = ''
    assortmentHeightUpperNetId.value = null
  }
  if (!showHeightLower.value) {
    providerLower.value = 'executor'
    heightLowerPart.value = ''
    assortmentHeightLowerNetId.value = null
  }
  if (!showSidePart.value) {
    providerSide.value = 'executor'
    widthSidePart.value  = ''

    assortmentSideGrilleNetId.value = null
    grilleLocation.value  = null
  }
  errHeightTop.value       = false
  errHeightUpperNet.value  = false
  errGrilleNet.value       = false
  errHeightLowerNet.value  = false
  errHeightLower.value     = false
  errWidthSide.value   = false
}

// ─── Синхронизация + сохранение ──────────────────────────────────────────────
function shieldDrawingValues() {
  const upperId = showHeightTop.value ? assortmentHeightUpperNetId.value : null
  const lowerId = showHeightLower.value ? assortmentHeightLowerNetId.value : null
  const sideId = showSidePart.value ? assortmentSideGrilleNetId.value : null
  const image = (id: number | null) => netItems.value.find(net => net.id === id)?.imageUrl ?? ''

  return {
    shieldType: shieldType.value,
    heightTopPart: showHeightTop.value ? heightTopPart.value : '',
    heightLowerPart: showHeightLower.value ? heightLowerPart.value : '',
    widthSidePart: showSidePart.value ? widthSidePart.value : '',
    assortmentHeightUpperNetId: upperId,
    assortmentHeightLowerNetId: lowerId,
    assortmentSideGrilleNetId: sideId,
    upperGrilleNetImage: image(upperId),
    lowerGrilleNetImage: image(lowerId),
    sideGrilleNetImage: image(sideId),
    grilleLocation: showSidePart.value ? grilleLocation.value : null,
    netWidthProviderTop: showHeightTop.value ? providerTop.value : '',
    netWidthProviderLower: showHeightLower.value ? providerLower.value : '',
    netWidthProviderSide: showSidePart.value ? providerSide.value : '',
  }
}

const drawingReady = ref(false)
useWicketDrawingPreview(() => drawingReady.value ? shieldDrawingValues() : {})

function syncCalcFields() {
  const fields = shieldDrawingValues()
  for (const key of Object.keys(fields) as (keyof typeof fields)[]) {
    Object.assign(calc[key], { value: fields[key] })
  }
}

function buildBlock() {
  const params: { paramCode?: string; name: string; value: string }[] = [
    { paramCode: 'frameSubtype', name: 'Тип щита', value: frameSubtypeLabel(calc.shieldType.value) },
  ]
  const provTop = providerTop.value
  const topVal = calc.heightTopPart.value
  if (showHeightTop.value && provTop !== '' && topVal && topVal !== '0' && Number(topVal) > 0) {
    params.push({ paramCode: 'upperHeight', name: 'Высота верхней части', value: topVal })
    if (provTop === 'executor') {
      const selUpperNet = netItems.value.find(n => n.id === assortmentHeightUpperNetId.value)
      if (selUpperNet) params.push({ paramCode: 'upperNet', name: 'Сетка верхней части', value: selUpperNet.model })
    } else if (provTop === 'customExecutor') {
      params.push({ paramCode: 'upperNet', name: 'Сетка верхней части', value: 'Сетка исполнителя нестандартная' })
    }
  }
  const provLower = providerLower.value
  const lowerVal = calc.heightLowerPart.value
  if (showHeightLower.value && provLower !== '' && lowerVal && lowerVal !== '0' && Number(lowerVal) > 0) {
    params.push({ paramCode: 'lowerHeight', name: 'Высота нижней части', value: lowerVal })
    if (provLower === 'executor') {
      const selLowerNet = netItems.value.find(n => n.id === assortmentHeightLowerNetId.value)
      if (selLowerNet) params.push({ paramCode: 'lowerNet', name: 'Сетка нижней части', value: selLowerNet.model })
    } else if (provLower === 'customExecutor') {
      params.push({ paramCode: 'lowerNet', name: 'Сетка нижней части', value: 'Сетка исполнителя нестандартная' })
    }
  }
  const provSide = providerSide.value
  const sideVal = calc.widthSidePart.value
  if (showSidePart.value && provSide !== '' && sideVal && sideVal !== '0' && Number(sideVal) > 0) {
    params.push({ paramCode: 'sideWidth', name: 'Ширина боковой части', value: sideVal })
    if (provSide === 'executor') {
      const selNet = netItems.value.find(n => n.id === assortmentSideGrilleNetId.value)
      if (selNet) params.push({ paramCode: 'sideNet', name: 'Сетка боковой решётки', value: selNet.model })
    } else if (provSide === 'customExecutor') {
      params.push({ paramCode: 'sideNet', name: 'Сетка боковой решётки', value: 'Сетка исполнителя нестандартная' })
    }
  }
  if (showSidePart.value && calc.grilleLocation.value) {
    params.push({ paramCode: 'grilleSide', name: 'Расположение решётки', value: grilleSideLabel(calc.grilleLocation.value) })
  }
  calc.updateOrCreateBlock('frameSubtype', params, 'Тип щита')
}

async function save(): Promise<boolean> {
  if (saving.value || !isCurrent()) return false
  if (!isFrameSubtypeCode(shieldType.value)) return false
  if (showSidePart.value && !isGrilleSide(grilleLocation.value)) return false
  if (showHeightTop.value && String(heightTopPart.value).trim() && invalidTopDimension.value) return false
  if (showHeightLower.value && String(heightLowerPart.value).trim() && invalidLowerDimension.value) return false
  const note = showCustomerNetNote.value ? customerNetNote.value.trim() || null : null
  const requestGeometry = JSON.stringify([shieldType.value,
    showHeightTop.value ? Number(heightTopPart.value) : 0,
    showHeightLower.value ? Number(heightLowerPart.value) : 0,
    showSidePart.value ? Number(widthSidePart.value) : 0,
    showSidePart.value ? grilleLocation.value : null,
  ])
  const clearLaying = String(calc.modelId.value) === '3' && requestGeometry !== savedGeometry
  const clearedLaying = { gapId: null, gapName: null, numberOfSticks: null, yardButtTrimCode: null, yardButtTrimSide: null, facadeButtTrimCode: null, facadeButtTrimSide: null, layingFacadeCode: null, layingYardCode: null, gapYardMm: null, numberOfSticksYard: null, yardTrimCode: null }
  const provTop = providerTop.value
  const provLower = providerLower.value
  const provSide = providerSide.value

  const topVal = showHeightTop.value ? (heightTopPart.value || '0') : '0'
  const lowerVal = showHeightLower.value ? (heightLowerPart.value || '0') : '0'
  const sideVal = showSidePart.value ? (widthSidePart.value || '0') : '0'

  saving.value = true
  saveError.value = ''
  try {
    await saveWicketData({
      ...calc.getBaseSavePayload(),
      ...(clearLaying ? clearedLaying : {}),
      shieldType:        shieldType.value,
      customerNetNote:   note,
      heightTopPart:    topVal,
      heightLowerPart:  lowerVal,
      widthSidePart:    sideVal,
      netWidthProviderTop:  showHeightTop.value ? provTop : undefined,
      netWidthProviderLower: showHeightLower.value ? provLower : undefined,
      netWidthProviderSide:  showSidePart.value ? provSide : undefined,
      assortmentHeightLowerNetId: showHeightLower.value
        ? (provLower === 'executor' ? assortmentHeightLowerNetId.value : null)
        : undefined,
      assortmentSideGrilleNetId: showSidePart.value
        ? (provSide === 'executor' ? assortmentSideGrilleNetId.value : null)
        : undefined,
      assortmentHeightUpperNetId: showHeightTop.value
        ? (provTop === 'executor' ? assortmentHeightUpperNetId.value : null)
        : undefined,
      grilleSideCode: showSidePart.value && isGrilleSide(grilleLocation.value) ? grilleLocation.value : null,
    })
  } catch (e) {
    if (isCurrent()) saveError.value = 'Не удалось сохранить щит. Нажмите «Далее», чтобы повторить.'
    return false
  } finally {
    saving.value = false
  }
  if (!isCurrent()) return false
  syncCalcFields()
  buildBlock()
  if (requestGeometry !== savedGeometry) calc.markFillingForRecalculation()
  calc.customerNetNote.value = note ?? ''
  if (!showCustomerNetNote.value) customerNetNote.value = ''
  savedGeometry = requestGeometry
  if (clearLaying) {
    calc.gapId.value = null
    calc.gapName.value = null
    calc.numberOfSticks.value = null
    calc.yardButtTrimCode.value = null
    calc.yardButtTrimSide.value = null
    calc.yardButtTrim.value = null
    calc.facadeButtTrimCode.value = null
    calc.facadeButtTrimSide.value = null
    calc.facadeButtTrim.value = null
    calc.layingFacadeCode.value = null
    calc.layingYardCode.value = null
    calc.gapYardMm.value = null
    calc.numberOfSticksYard.value = null
    calc.yardTrimCode.value = null
    calc.data.value = calc.data.value.filter(block => !['fenceLayingFacade', 'fenceLayingYard', 'yardFenceTrim'].includes(block.blockCode ?? ''))
  }

  if (calc.priceRetail.value) {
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
      console.warn('recalculate:', e)
    }
  }
  return true
}

// ─── Валидация ───────────────────────────────────────────────────────────────
const invalidTopDimension = computed(() => showHeightTop.value && !validNetHeight(heightTopPart.value, catalogMeshWidth(assortmentHeightUpperNetId.value) ?? calc.heightTopPart.value))
const invalidLowerDimension = computed(() => showHeightLower.value && !validNetHeight(heightLowerPart.value, catalogMeshWidth(assortmentHeightLowerNetId.value) ?? calc.heightLowerPart.value))
const invalidSideDimension = computed(() => showSidePart.value && !validSideNetWidth(widthSidePart.value, catalogMeshWidth(assortmentSideGrilleNetId.value) ?? calc.widthSidePart.value))
const missingCustomerNetNote = computed(() => showCustomerNetNote.value && !customerNetNote.value.trim())
const stepValid = computed(() => isFrameSubtypeCode(shieldType.value)
  && (!showSidePart.value || isGrilleSide(grilleLocation.value))
  && !invalidTopDimension.value && !invalidLowerDimension.value && !invalidSideDimension.value
  && !missingUpperNet.value && !missingLowerNet.value && !missingSideNet.value
  && !missingCustomerNetNote.value)
const nextDisabled = computed(() => saving.value || !stepValid.value)

function validate(): boolean {
  validationAttempted.value = true
  errHeightTop.value = invalidTopDimension.value
  errHeightLower.value = invalidLowerDimension.value
  errWidthSide.value = invalidSideDimension.value
  errHeightUpperNet.value = missingUpperNet.value
  errHeightLowerNet.value = missingLowerNet.value
  errGrilleNet.value = missingSideNet.value
  customerNetNoteInvalid.value = missingCustomerNetNote.value

  return stepValid.value
}

async function validateAndSave(): Promise<boolean> {
  if (!validate()) return false
  const values = draft.snapshot()
  const saved = await save()
  if (saved) draft.confirmed(values)
  return saved
}

const leaveAttempt = createStepLeaveAttempt(validateAndSave, () => emit('next'))
const { validateBeforeLeave, next: handleNext } = leaveAttempt

defineExpose({ validateBeforeLeave: (direction?: 'back' | 'forward') => direction === 'back' || (direction === 'forward' ? !draft.hasChanges() : validateBeforeLeave()) })

// ─── Монтирование ────────────────────────────────────────────────────────────
onMounted(async () => {
  calc.setActivePage('page3')

  customerNetNote.value = calc.customerNetNote.value
  // Восстанавливаем сохранённые значения
  shieldType.value = calc.shieldType.value
  const unresolvedSubtype = !isFrameSubtypeCode(shieldType.value)
  // Инициализация provider из calc (при загрузке сохранённых данных)
  const savedProvTop = calc.netWidthProviderTop.value
  const savedProvLower = calc.netWidthProviderLower.value
  const savedProvSide = calc.netWidthProviderSide.value
  providerTop.value = showHeightTop.value ? restoreShieldNetProvider(savedProvTop) : 'executor'
  providerLower.value = showHeightLower.value ? restoreShieldNetProvider(savedProvLower) : 'executor'
  providerSide.value = showSidePart.value ? restoreShieldNetProvider(savedProvSide) : 'executor'
  const savedTop = calc.heightTopPart.value
  if ((unresolvedSubtype || showHeightTop.value) && savedTop && savedTop !== '0' && Number(savedTop) > 0) {
    heightTopPart.value = String(savedTop)
  }
  const savedLower = calc.heightLowerPart.value
  if ((unresolvedSubtype || showHeightLower.value) && savedLower && savedLower !== '0' && Number(savedLower) > 0) {
    heightLowerPart.value = String(savedLower)
  }
  const savedSide = calc.widthSidePart.value
  if ((unresolvedSubtype || showSidePart.value) && savedSide && savedSide !== '0' && Number(savedSide) > 0) {
    widthSidePart.value = String(savedSide)
  }
  grilleLocation.value = calc.grilleLocation.value
  await loadNets()
  // Восстанавливаем сохранённый выбор по ID, сохраняя исторические размеры.
  if (unresolvedSubtype) {
    assortmentHeightLowerNetId.value = calc.assortmentHeightLowerNetId.value === null ? null : Number(calc.assortmentHeightLowerNetId.value)
    assortmentSideGrilleNetId.value = calc.assortmentSideGrilleNetId.value === null ? null : Number(calc.assortmentSideGrilleNetId.value)
  } else if (showHeightLower.value) {
    const lowerId = calc.assortmentHeightLowerNetId.value ?? calc.assortmentSideGrilleNetId.value
    if (lowerId) assortmentHeightLowerNetId.value = Number(lowerId)
  } else if (showSidePart.value && calc.assortmentSideGrilleNetId.value) {
    assortmentSideGrilleNetId.value = Number(calc.assortmentSideGrilleNetId.value)
  }
  if (calc.assortmentHeightUpperNetId.value && (unresolvedSubtype || showHeightTop.value)) {
    assortmentHeightUpperNetId.value = Number(calc.assortmentHeightUpperNetId.value)
  }
  draft.restore()
  drawingReady.value = true

})
</script>

<template>
  <div class="flex flex-col gap-4">

    <!-- Заголовок + кнопки -->
    <div class="sticky-header-fill sticky top-0 z-10 pb-2 bg-gray-50 border-b border-gray-200 flex items-center justify-between flex-wrap gap-2">
      <B24Button label="Назад" color="air-secondary" @click="emit('back')" />
      <span class="text-2xl font-bold flex-1 text-center">Щит</span>
      <B24Button label="Далее" color="air-secondary" :disabled="nextDisabled" @click="handleNext" />
    </div>

    <p v-if="saveError" role="alert" class="text-red-700">{{ saveError }}</p>
    <div class="flex flex-col gap-5 px-1">

      <!-- Типы щита -->
      <div class="shield-grid" :data-missing-choice="!isFrameSubtypeCode(shieldType) || undefined">
        <label
          v-for="opt in shieldOptions"
          :key="opt.value"
          class="lock-card"
        >
          <input
            v-model="shieldType"
            type="radio"
            :value="opt.value"
            class="sr-only"
            @change="onShieldTypeChange"
          />
          <div class="card-content">
            <img
              v-if="opt.img"
              :src="opt.img"
              :alt="opt.label"
              class="w-full h-[120px] object-contain mb-2"
            />
            <span class="block text-sm font-semibold text-center">{{ opt.label }}</span>
          </div>
        </label>
      </div>

      <p v-if="validationAttempted && !isFrameSubtypeCode(shieldType)" role="alert" class="text-sm text-red-700">Выберите тип щита</p>

      <div v-if="showSidePart" class="flex flex-col gap-3">
        <span class="font-semibold text-sm wicket-field-heading">Расположение решётки</span>
        <div class="grille-location-cards wicket-choice-group" :data-missing-choice="!isGrilleSide(grilleLocation) || undefined">
          <label
            v-for="opt in grilleLocationOptions"
            :key="opt.value"
            class="lock-card provider-card"
          >
            <input
              v-model="grilleLocation"
              type="radio"
              :value="opt.value"
              class="sr-only"
            />
            <div class="card-content">
              <span class="block text-sm font-semibold text-center">{{ opt.label }}</span>
            </div>
          </label>
        </div>
        <p v-if="validationAttempted && !isGrilleSide(grilleLocation)" role="alert" class="text-sm text-red-700">Выберите расположение решётки</p>
      </div>

      <p v-if="netsLoading" role="status" class="text-sm text-gray-600">Загрузка сеток…</p>
      <div v-else-if="netsLoadFailed" role="alert" class="text-sm text-red-600">
        Не удалось загрузить список сеток.
        <button type="button" class="underline" @click="loadNets">Повторить</button>
      </div>
      <p v-else-if="!netItems.length && (showHeightTop || showHeightLower || showSidePart)" role="status" class="text-sm text-gray-600">
        Нет доступных активных сеток.
      </p>

      <!-- Высота верхней части (Тип_3, Тип_5) -->
      <div v-if="showHeightTop" class="flex flex-col gap-3">
        <div class="provider-cards-grid wicket-choice-group">
          <label
            v-for="opt in providerOptions"
            :key="'top-' + opt.value"
            class="lock-card provider-card"
          >
            <input
              v-model="providerTop"
              type="radio"
              name="provider-top"
              :value="opt.value"
              class="sr-only"
              @change="onProviderTopChange"
            />
            <div class="card-content">
              <span class="block text-[14px] font-semibold text-center">{{ opt.label }}</span>
            </div>
          </label>
        </div>
        <template v-if="showHeightTop">
          <div v-if="showInputTop" class="flex flex-col gap-2">
            <label class="font-semibold text-sm whitespace-nowrap wicket-field-heading" for="heightTopPartCustom">
              Высота верхней части (мм)
            </label>
            <input
              id="heightTopPartCustom"
              :value="millimeterInputValue(heightTopPart, calc.heightTopPart.value)"
              type="number"
              :min="MIN_NET_HEIGHT"
              :max="MAX_NET_HEIGHT"
              step="1"
              class="w-full px-3 py-2 border rounded border-gray-300 bg-white"
              :class="invalidTopDimension ? 'border-red-500' : ''"
              :placeholder="netHeightRange"
              :aria-invalid="invalidTopDimension"
              :aria-describedby="invalidTopDimension ? 'heightTopPartCustom-error' : undefined"
              inputmode="numeric"
              @input="heightTopPart = enteredMillimeters($event); errHeightTop = false"
            />
            <p v-if="invalidTopDimension" id="heightTopPartCustom-error" role="alert" class="text-sm text-red-700">Введите целое число от 50 до 500 мм</p>
          </div>
          <!-- Карточки выбора сетки верхней части (только для executor) -->
          <div
            v-if="isExecutorTop"
            class="w-full p-3 rounded-lg"
            :class="(missingUpperNet || invalidTopDimension) ? 'ring-2 ring-red-500 bg-red-50' : ''"
          >
            <p class="font-semibold text-sm mb-2 wicket-field-heading">Выберите сетку верхней части</p>
            <div class="net-cards-row">
              <div
                v-for="net in horizontalNetItems"
                :key="net.id"
                role="button"
                tabindex="0"
                class="lock-card grille-net-card"
                :class="{ 'card-selected': assortmentHeightUpperNetId === net.id }"
                @click="onHeightUpperNetSelect(net)"
                @keydown.enter="onHeightUpperNetSelect(net)"
              >
                <div class="card-content">
                  <img
                    :src="net.imageUrl || PLACEHOLDER_IMAGE"
                    :alt="net.title || net.model"
                    class="w-full h-[100px] object-contain mb-2 bg-gray-100 rounded"
                  />
                  <span class="block text-sm font-semibold text-center">{{ net.title || net.model }}</span>
                  <span class="block text-sm text-gray-600 text-center">Ширина {{ formatMillimeters(net.sizeA) }} мм</span>
                </div>
              </div>
            </div>
            <p v-if="!netsLoading && !netsLoadFailed && netItems.length && !horizontalNetItems.length" role="status" class="text-sm text-red-700">Нет сеток высотой {{ netHeightRange }}</p>
            <p v-if="errHeightUpperNet || errHeightTop" role="alert" class="text-sm text-red-700">Выберите сетку верхней части</p>
          </div>
        </template>
      </div>

      <!-- Высота нижней части (Тип_2, Тип_3) -->
      <div v-if="showHeightLower" class="flex flex-col gap-3">
        <div class="provider-cards-grid wicket-choice-group">
          <label
            v-for="opt in providerOptions"
            :key="'lower-' + opt.value"
            class="lock-card provider-card"
          >
            <input
              v-model="providerLower"
              type="radio"
              name="provider-lower"
              :value="opt.value"
              class="sr-only"
              @change="onProviderLowerChange"
            />
            <div class="card-content">
              <span class="block text-[14px] font-semibold text-center">{{ opt.label }}</span>
            </div>
          </label>
        </div>
        <template v-if="showHeightLower">
          <div v-if="showInputLower" class="flex flex-col gap-2">
            <label class="font-semibold text-sm whitespace-nowrap wicket-field-heading" for="heightLowerPartCustom">
              Высота нижней части (мм)
            </label>
            <input
              id="heightLowerPartCustom"
              :value="millimeterInputValue(heightLowerPart, calc.heightLowerPart.value)"
              type="number"
              :min="MIN_NET_HEIGHT"
              :max="MAX_NET_HEIGHT"
              step="1"
              class="w-full px-3 py-2 border rounded border-gray-300 bg-white"
              :class="invalidLowerDimension ? 'border-red-500' : ''"
              :placeholder="netHeightRange"
              :aria-invalid="invalidLowerDimension"
              :aria-describedby="invalidLowerDimension ? 'heightLowerPartCustom-error' : undefined"
              inputmode="numeric"
              @input="heightLowerPart = enteredMillimeters($event); errHeightLower = false"
            />
            <p v-if="invalidLowerDimension" id="heightLowerPartCustom-error" role="alert" class="text-sm text-red-700">Введите целое число от 50 до 500 мм</p>
          </div>
          <div
            v-if="isExecutorLower"
            class="w-full p-3 rounded-lg"
            :class="(missingLowerNet || invalidLowerDimension) ? 'ring-2 ring-red-500 bg-red-50' : ''"
          >
            <p class="font-semibold text-sm mb-2 wicket-field-heading">Выберите сетку нижней части</p>
            <div class="net-cards-row">
              <div
                v-for="net in horizontalNetItems"
                :key="net.id"
                role="button"
                tabindex="0"
                class="lock-card grille-net-card"
                :class="{ 'card-selected': assortmentHeightLowerNetId === net.id }"
                @click="onHeightLowerNetSelect(net)"
                @keydown.enter="onHeightLowerNetSelect(net)"
              >
                <div class="card-content">
                  <img
                    :src="net.imageUrl || PLACEHOLDER_IMAGE"
                    :alt="net.title || net.model"
                    class="w-full h-[100px] object-contain mb-2 bg-gray-100 rounded"
                  />
                  <span class="block text-sm font-semibold text-center">{{ net.title || net.model }}</span>
                  <span class="block text-sm text-gray-600 text-center">Ширина {{ formatMillimeters(net.sizeA) }} мм</span>
                </div>
              </div>
            </div>
            <p v-if="!netsLoading && !netsLoadFailed && netItems.length && !horizontalNetItems.length" role="status" class="text-sm text-red-700">Нет сеток высотой {{ netHeightRange }}</p>
            <p v-if="errHeightLowerNet || errHeightLower" role="alert" class="text-sm text-red-700">Выберите сетку нижней части</p>
          </div>
        </template>
      </div>

      <!-- Ширина боковой решётки (Тип_4) -->
      <div v-if="showSidePart" class="flex flex-col gap-3">
        <div class="provider-cards-grid wicket-choice-group">
          <label
            v-for="opt in providerOptions"
            :key="'side-' + opt.value"
            class="lock-card provider-card"
          >
            <input
              v-model="providerSide"
              type="radio"
              name="provider-side"
              :value="opt.value"
              class="sr-only"
              @change="onProviderSideChange"
            />
            <div class="card-content">
              <span class="block text-[14px] font-semibold text-center">{{ opt.label }}</span>
            </div>
          </label>
        </div>
        <template v-if="showSidePart">
          <div v-if="showInputSide" class="flex flex-col gap-2">
            <label class="font-semibold text-sm whitespace-nowrap wicket-field-heading" for="widthSidePartCustom">
              Ширина боковой решётки (мм)
            </label>
            <input
              id="widthSidePartCustom"
              :value="millimeterInputValue(widthSidePart, calc.widthSidePart.value)"
              type="number"
              min="1"
              :max="MAX_SIDE_NET_WIDTH"
              step="1"
              class="w-full px-3 py-2 border rounded border-gray-300 bg-white"
              :class="invalidSideDimension ? 'border-red-500' : ''"
              :placeholder="`1–${MAX_SIDE_NET_WIDTH} мм`"
              :aria-invalid="invalidSideDimension"
              :aria-describedby="invalidSideDimension ? 'widthSidePartCustom-error' : undefined"
              inputmode="numeric"
              @input="widthSidePart = enteredMillimeters($event); errWidthSide = false"
            />
            <p v-if="invalidSideDimension" id="widthSidePartCustom-error" role="alert" class="text-sm text-red-700">Введите целое число от 1 до {{ MAX_SIDE_NET_WIDTH }} мм</p>
          </div>
          <div
            v-if="isExecutorSide"
            class="w-full mt-2 p-3 rounded-lg"
            :class="(missingSideNet || errWidthSide) ? 'ring-2 ring-red-500 bg-red-50' : ''"
          >
            <p class="font-semibold text-sm mb-2 wicket-field-heading">Выберите сетку боковой части</p>
            <div class="net-cards-row">
              <div
                v-for="net in sideNetItems"
                :key="net.id"
                role="button"
                tabindex="0"
                class="lock-card grille-net-card"
                :class="{ 'card-selected': assortmentSideGrilleNetId === net.id }"
                @click="onGrilleNetSelect(net)"
                @keydown.enter="onGrilleNetSelect(net)"
              >
                <div class="card-content">
                  <img
                    :src="net.imageUrl || PLACEHOLDER_IMAGE"
                    :alt="net.title || net.model"
                    class="w-full h-[100px] object-contain mb-2 bg-gray-100 rounded"
                  />
                  <span class="block text-sm font-semibold text-center">{{ net.title || net.model }}</span>
                  <span class="block text-sm text-gray-600 text-center">Ширина {{ formatMillimeters(net.sizeA) }} мм</span>
                </div>
              </div>
            </div>
            <p v-if="errGrilleNet || errWidthSide" role="alert" class="text-sm text-red-700">Выберите сетку боковой части</p>
          </div>
        </template>
      </div>

      <div v-if="showCustomerNetNote" class="space-y-2">
        <label for="customerNetNote" class="block text-sm font-semibold wicket-field-heading">Примечание</label>
        <textarea
          id="customerNetNote"
          :placeholder="netNotePlaceholder"
          v-model="customerNetNote"
          required
          :aria-invalid="!customerNetNote.trim()"
          :aria-describedby="customerNetNoteInvalid ? 'customer-net-note-error' : undefined"
          @input="customerNetNoteInvalid = false"
          rows="5"
          maxlength="1000"
          class="block w-full rounded border border-gray-300 bg-white px-3 py-2 aria-invalid:border-red-500"
        />
        <p v-if="customerNetNoteInvalid" id="customer-net-note-error" role="alert" class="text-sm text-red-700">Заполните примечание к сетке</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.shield-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 12px;
  padding: 4px;
}

.net-cards-row {
  display: flex;
  flex-wrap: nowrap;
  gap: 12px;
  padding: 4px;
  overflow-x: auto;
  scrollbar-width: thin;
  -webkit-overflow-scrolling: touch;
}

.net-cards-row .lock-card,
.net-cards-row .grille-net-card {
  flex-shrink: 0;
  width: 140px;
}

.lock-card {
  cursor: pointer;
  border: 2px solid #e5e7eb;
  border-radius: 12px;
  overflow: hidden;
  background: #fff;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.lock-card:hover {
  border-color: #93c5fd;
}

.lock-card:has(input[type="radio"]:checked),
.card-selected {
  border-color: #3b82f6;
  box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.15);
}

.card-selected .card-content {
  background: #eff6ff;
}

.card-content {
  padding: 12px;
  background: transparent;
  transition: background 0.15s ease;
}

.provider-card:has(input[type="radio"]:checked),
.lock-card:not(.provider-card):has(input[type="radio"]:checked) .card-content {
  background: #eff6ff;
}
</style>
