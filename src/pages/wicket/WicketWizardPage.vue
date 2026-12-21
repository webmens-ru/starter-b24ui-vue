<script setup lang="ts">
import { loadFillingMaterialGroupLabels } from '../../app/fillingMaterialGroups'
import { shallowRef, ref, computed, onMounted, onUnmounted, watch, provide, type Component } from 'vue'
import { useRoute } from 'vue-router'
import { ru } from '@bitrix24/b24ui-nuxt/locale'
import { revealSelectedFillingMaterial } from './revealSelectedFillingMaterial'
import { registerWicketPriceGuard } from '../../app/api/wicketPriceGuard'
import { withoutSummaryBlock } from '../../app/summaryCodes'
import { isPositiveSafeInteger, parsePositiveDecimalId } from '../../app/positiveDecimalId'
import { navigateToProductRows } from '../../app/productRowReturnNavigation'
import { provideWicketDrawingPreview } from '../../components/wicket/drawing/wicketDrawingPreview'
import { useCalculation } from '../../composables/useCalculation'
import { useWicketLockCatalogStore } from '../../stores/wicket/wicketLockCatalogStore'
import {
  getWicketAccessoryComposition,
  loadCoherentWicketState,
  recalculate,
  saveWicketData,
  onWicketProductRowLockConflict,
} from '../../app/api/wicket'
import type { ProductRowContext } from '../../app/api/productRows'
import { WICKET_CALCULATION_KEY, type WicketCalculationApi } from './wicketCalculationInjection'
import type { WicketSharedNavState } from './wicketNavTypes'
import { coverStripError } from '../../components/wicket/coverStripState'
import { WICKET_ROUTE_KEY, type WicketMenuItem, type WicketRouteDefinition } from './wicketRoute'
import type { WicketStepNavigationGuard } from './wicketStepNavigationGuard'

declare const window: Window & {
  _PARAMS_?: { placementOptions?: { id?: string | number; modelId?: string } }
}

import WicketMenu from '../../components/WicketMenu.vue'
import AdditionalMaterials from '../../components/wicket/AdditionalMaterials.vue'
import PricePanel from '../../components/PricePanel.vue'
import End from '../../components/wicket/End.vue'
import DrawingPanel from '../../components/DrawingPanel.vue'
import CalculateTable from '../../components/CalculateTable.vue'

const props = defineProps<{
  stepComponents: Record<string, Component>
  route: WicketRouteDefinition
}>()

provideWicketDrawingPreview()

const calc: WicketCalculationApi = useCalculation()
const lockCatalog = useWicketLockCatalogStore()
provide(WICKET_CALCULATION_KEY, calc)
provide(WICKET_ROUTE_KEY, props.route)

const { activePage, visitedPages, isPageAccessible, setActivePage, loadFromApi, reset } = calc

const currentRoute = useRoute()
/** modelId из пути /wicket/typeN, затем из _PARAMS_ или '1' по умолчанию. */
const resolvedModelId = (): string => {
  const m = currentRoute.path.match(/\/wicket\/type(\d+)$/)
  if (m) return m[1]
  const fromParams = window._PARAMS_?.placementOptions?.modelId
  return fromParams ? String(fromParams) : '1'
}
calc.modelId.value = resolvedModelId()

const windowWidth = ref(window.innerWidth)
const loadError = ref<string | null>(null)
const showLoadErrorModal = ref(false)
const showLockConflictModal = ref(false)
function reloadCalculation(): void {
  window.location.reload()
}
const loadPending = ref(true)
const isMobile = computed(() => windowWidth.value < 1024)
const currentComponent = shallowRef<Component | null>(null)
const activeStepRef = ref<WicketStepNavigationGuard | null>(null)
function routeQueryValueKey(value: unknown): string {
  if (value === undefined) return 'undefined'
  if (value === null) return 'null'
  return `${typeof value}:${String(value)}`
}
const routeContextKey = computed(() => [
  currentRoute.path,
  routeQueryValueKey(currentRoute.query.orderId),
  routeQueryValueKey(currentRoute.query.productRowId),
  resolvedModelId(),
].join('|'))
let mounted = false
let initGeneration = 0
let stopWicketLockConflict: (() => void) | undefined
type NavigationAttempt = {
  generation: number
  contextKey: string
  sourcePage: string
  sourceStep: WicketStepNavigationGuard | null
}
let pendingNavigation: NavigationAttempt | null = null

function isCurrentNavigationAttempt(attempt: NavigationAttempt): boolean {
  return mounted
    && attempt.generation === initGeneration
    && attempt.contextKey === routeContextKey.value
    && attempt.sourcePage === activePage.value
    && attempt.sourceStep === activeStepRef.value
}

let resizeTimer: ReturnType<typeof setTimeout>
function onResize() {
  clearTimeout(resizeTimer)
  resizeTimer = setTimeout(() => { windowWidth.value = window.innerWidth }, 100)
}
async function resolveProductRowContext(): Promise<ProductRowContext | null> {
  const parsedOrderId = parsePositiveDecimalId(currentRoute.query.orderId)
  const parsedProductRowId = parsePositiveDecimalId(currentRoute.query.productRowId)
  const routeOrderId = parsedOrderId.kind === 'valid' ? parsedOrderId.value : null
  const routeProductRowId = parsedProductRowId.kind === 'valid' ? parsedProductRowId.value : null

  if (routeOrderId && routeProductRowId) {
    return { orderId: routeOrderId, productRowId: routeProductRowId, modelId: resolvedModelId() }
  }
  if (parsedOrderId.kind === 'invalid' || parsedProductRowId.kind === 'invalid') {
    loadError.value = 'Некорректный контекст товарной позиции'
    showLoadErrorModal.value = true
    return null
  }

  initGeneration += 1
  navigateToProductRows()
  return null
}

function returnToOrder(): void {
  navigateToProductRows()
}

function isCurrentInitialization(generation: number): boolean {
  return mounted && generation === initGeneration
}

async function initCalculation(): Promise<void> {
  const generation = ++initGeneration
  pendingNavigation = null
  loadPending.value = true
  loadError.value = null
  showLoadErrorModal.value = false
  currentComponent.value = null
  reset()
  try {
    const context = await resolveProductRowContext()
    if (!isCurrentInitialization(generation)) return
    if (!context) return
    const [coherentState, lockItems] = await Promise.all([
      loadCoherentWicketState(context),
      lockCatalog.load(Number(context.modelId)).catch(error => {
        console.warn('getLocks:', error)
        return []
      }),
      loadFillingMaterialGroupLabels(),
    ])
    if (!isCurrentInitialization(generation)) return
    calc.addonItems.value = { doorCloser: [], bumper: [], skud: [] }
    calc.availableSections.value = []
    calc.applyAccessoryComposition(coherentState.accessoryComposition)
    const selectedLock = lockItems.find(lock => lock.id === coherentState.wicketData.lockSetId)
    loadFromApi(selectedLock
      ? {
          ...coherentState.wicketData,
          typeLock: selectedLock.marking,
          ...(coherentState.wicketData.lockPenMaterialItemId == null
            ? { lockPenId: null, lockPenColorId: null, lockPenColor: '' }
            : {}),
        }
      : coherentState.wicketData)
    calc.orderId.value = context.orderId
    calc.productRowId.value = context.productRowId
    calc.modelId.value = context.modelId
    switchTo('page7')
  } catch (e: unknown) {
    if (!isCurrentInitialization(generation)) return
    loadError.value = 'Ошибка загрузки расчёта'
    showLoadErrorModal.value = true
  } finally {
    if (isCurrentInitialization(generation)) loadPending.value = false
  }
}

onMounted(() => {
  mounted = true
  stopWicketLockConflict = onWicketProductRowLockConflict(context => {
    if (
      calc.orderId.value === context.orderId
      && calc.productRowId.value === context.productRowId
      && (String(calc.modelId.value) === context.modelId || context.modelId === 'accessory-composition')
    ) {
      showLockConflictModal.value = true
      if (context.modelId === 'accessory-composition') {
        const generation = initGeneration
        const orderId = context.orderId
        const productRowId = context.productRowId
        void getWicketAccessoryComposition({ orderId: context.orderId, productRowId: context.productRowId })
          .then(composition => {
            if (
              isCurrentInitialization(generation)
              && calc.orderId.value === orderId
              && calc.productRowId.value === productRowId
            ) calc.applyAccessoryComposition(composition)
          })
          .catch(error => console.warn('getWicketAccessoryComposition:', error))
      }
    }
  })
  window.addEventListener('resize', onResize)
  void initCalculation()
})
onUnmounted(() => {
  mounted = false
  initGeneration += 1
  pendingNavigation = null
  stopWicketLockConflict?.()
  window.removeEventListener('resize', onResize)
  clearTimeout(resizeTimer)
})

watch(routeContextKey, () => {
  if (mounted) void initCalculation()
})

const showWarningModal = ref(false)
const showSummary = ref(windowWidth.value >= 1024)
const sidebarPriceTarget = ref<HTMLElement | null>(null)
const menuCollapsed = ref(false)
const menuOpen = ref(false)

watch(isMobile, (mobile) => {
  menuOpen.value = false
  showSummary.value = !mobile
})

const sectionState = computed(getNavState)

const sectionValidations = computed(() =>
  props.route.validations(sectionState.value),
)

const activeMenuPage = computed(() => props.route.sections.find(section => section.pages.includes(activePage.value))?.menu.page ?? activePage.value)

const menuItems = computed(() =>
  props.route.menu(sectionState.value),
)

const summaryBlockOrder = computed(() =>
  props.route.sections.flatMap(section => section.summaryBlockCodes ?? []),
)

const sectionPriceErrors = computed(() => {
  const errors = Array.from(sectionValidations.value.values())
    .filter(validation => !validation.valid)
    .flatMap(validation => validation.errors.length ? validation.errors : ['Завершите заполнение всех разделов.'])
  const coverError = coverStripError(calc.coverStripDrafts.value)
  return coverError && !errors.includes(coverError) ? [...errors, coverError] : errors
})
const priceAllowed = computed(() => !loadPending.value && sectionPriceErrors.value.length === 0)

const incompletePages = computed(() => {
  const incomplete = new Set(
    Array.from(sectionValidations.value.entries())
      .filter(([, validation]) => !validation.valid)
      .map(([page]) => page),
  )
  if (activePage.value === 'page_cover_strip') {
    // The sidebar reflects current edits while pricing still uses confirmed data.
    const draftValid = activeStepRef.value?.isCoverStripDraftValid?.()
    if (draftValid === true) incomplete.delete('page_cover_strip')
    if (draftValid === false) incomplete.add('page_cover_strip')
  }
  return [...incomplete]
})

const requiresFillingRecalculation = computed(() => ['3', '6'].includes(String(calc.modelId.value))
  && calc.providesMaterial.value !== 'customer' && calc.fillingNeedsRecalculation.value)

function getNavState(): WicketSharedNavState {
  return {
    lamelConcaveSideSelectable: calc.lamelConcaveSideSelectable.value,
    hasFenceEdges: String(calc.modelId.value) === '3' && calc.fenceEdgeOptions.value.some(edge => Number(calc.raspolozheniyePolotna.value === 'horizontal' ? edge.isHorizontal : edge.isVertical) === 1),
    fillingNeedsRecalculation: requiresFillingRecalculation.value,
    providesMaterial: calc.providesMaterial.value,
    coverStripDrafts: calc.coverStripDrafts.value,
    modelId: String(calc.modelId.value ?? ''),
    materialFacadeGlob: calc.materialFacadeGlob.value,
    fillSide: calc.fillSide.value,
    raspolozheniyePolotna: calc.raspolozheniyePolotna.value,
    shieldType: calc.shieldType.value,
    grilleLocation: calc.grilleLocation.value,
    materialYardGlob: calc.materialYardGlob.value,
    isThereLock: calc.isThereLock.value,
    providesLock: calc.providesLock.value,
    doesPaintingFrameCode: calc.doesPaintingFrameCode.value,
    availableSections: calc.availableSections.value,
    additionalPenStreetMode: calc.additionalPenStreetMode.value,
    additionalPenYardMode: calc.additionalPenYardMode.value,
    additionalPenStreetNote: calc.additionalPenStreetNote.value,
    additionalPenYardNote: calc.additionalPenYardNote.value,
    additionalPenStreetMaterialItemId: calc.additionalPenStreetMaterialItemId.value,
    additionalPenYardMaterialItemId: calc.additionalPenYardMaterialItemId.value,
    layingFacadeCode: calc.layingFacadeCode.value,
    layingYardCode: calc.layingYardCode.value,
    gapName: calc.gapName.value,
    gapYardMm: calc.gapYardMm.value,
  facadeButtTrimCode: calc.facadeButtTrimCode.value,
  yardButtTrimCode: calc.yardButtTrimCode.value,
  facadeButtTrimSide: calc.facadeButtTrimSide.value,
  yardButtTrimSide: calc.yardButtTrimSide.value,
  facadeButtTrim: calc.facadeButtTrim.value,
  yardButtTrim: calc.yardButtTrim.value,
  yardTrimCode: calc.yardTrimCode.value,
    thicknessFacade: calc.thicknessFacade.value,
    thicknessYard: calc.thicknessYard.value,
    idFacade: calc.idFacade.value,
    idYard: calc.idYard.value,
    lockSetId: calc.lockSetId.value,
    widthProyema: calc.widthProyema.value,
    heightProyema: calc.heightProyema.value,
  }
}

function getNextPage(from: string): string | null {
  return props.route.next(from, getNavState())
}

function getPrevPage(from: string): string | null {
  return props.route.prev(from, getNavState())
}

const stepContent = ref<HTMLElement | null>(null)
watch([activePage, loadPending, stepContent], ([, pending, element], _, onCleanup) => {
  if (!pending && element) onCleanup(revealSelectedFillingMaterial(element))
}, { flush: 'post' })

const penCatalogSide = computed(() => activePage.value === 'page_pen_catalog_yard' ? 'yard'
  : activePage.value === 'page_pen_catalog' ? 'street' : undefined)
const penCatalogProps = computed(() => penCatalogSide.value ? { catalogSide: penCatalogSide.value } : {})

function switchTo(page: string) {
  if (page === 'page12') return
  const component = page === 'page_additional_materials' ? AdditionalMaterials : props.stepComponents[page === 'page_pen_catalog_yard' ? 'page_pen_catalog' : page]
  if (component) {
    if (page !== activePage.value && (page === 'page_pen_catalog' || page === 'page_pen_catalog_yard') && stepContent.value) {
      stepContent.value.scrollTop = 0
    }
    currentComponent.value = component
    setActivePage(page)
  }
}

async function runGuardedNavigation(
  navigate: () => void,
  direction?: 'back' | 'forward',
  confirm?: () => boolean | Promise<boolean>,
): Promise<boolean> {
  if (!mounted || (pendingNavigation && isCurrentNavigationAttempt(pendingNavigation))) return false
  const attempt: NavigationAttempt = {
    generation: initGeneration,
    contextKey: routeContextKey.value,
    sourcePage: activePage.value,
    sourceStep: activeStepRef.value,
  }
  pendingNavigation = attempt
  try {
    const allowed = confirm ? await confirm() : await attempt.sourceStep?.validateBeforeLeave?.(direction)
    if (allowed === false || !isCurrentNavigationAttempt(attempt)) return false
    navigate()
    return true
  } finally {
    if (pendingNavigation === attempt) pendingNavigation = null
  }
}

function prepareCalculation(): Promise<boolean> {
  const confirm = activePage.value === 'page_additional_materials'
    ? activeStepRef.value?.confirmForCalculation
    : undefined
  return runGuardedNavigation(() => {}, 'forward', confirm)
}

async function recoverLouverLayout(target: unknown): Promise<void> {
  if (String(calc.modelId.value) !== '6' || activePage.value !== 'page2_facade_zhalyuzi_layout' || calc.materialFacadeGlob.value !== 'louver') return
  if (activeStepRef.value?.canRecoverLouverLayout?.() !== true) return
  if (target !== 'material' && target !== 'size') return
  await runGuardedNavigation(() => switchTo(target === 'material' ? 'page2_facade_zhalyuzi' : 'page7'))
}

function isCoverStripAdvance(page: string): boolean {
  return activePage.value === 'page_cover_strip' && page === 'page_additional_materials'
    && getNextPage(activePage.value) === page
}

function isMenuPageAccessible(page: string): boolean {
  if (isCoverStripAdvance(page)) {
    return activeStepRef.value?.isCoverStripDraftValid?.() === true
      && props.route.canNavigate?.(activePage.value, page, sectionState.value) !== false
  }
  return isPageAccessible(page)
}

async function onMenuSelect(item: WicketMenuItem): Promise<void> {
  if (!isMenuPageAccessible(item.page) || props.route.canNavigate?.(activePage.value, item.page, sectionState.value) === false) {
    showWarningModal.value = true
    return
  }
  const confirmCoverStrip = isCoverStripAdvance(item.page)
  const isReturnToPenConfiguration = penCatalogSide.value !== undefined && item.page === 'page10'
  const isEarlierSection = props.route.sections.findIndex(section => section.pages.includes(item.page))
    < props.route.sections.findIndex(section => section.pages.includes(activePage.value))
  await runGuardedNavigation(() => {
    if (props.route.canNavigate?.(activePage.value, item.page, sectionState.value) === false) {
      showWarningModal.value = true
      return
    }
    switchTo(item.page)
    if (confirmCoverStrip && activePage.value === item.page) void refreshNavigationPrice()
  }, confirmCoverStrip ? undefined : isReturnToPenConfiguration || isEarlierSection ? 'back' : 'forward')
  if (mounted) menuOpen.value = false
}

let priceAttempt = 0

function clearPrice(): void {
  calc.priceDealer.value = ''
  calc.priceRetail.value = ''
  if (calc.data.value.some(block => block.blockCode === 'price')) {
    calc.data.value = withoutSummaryBlock(calc.data.value, 'price')
  }
}

watch(() => [calc.orderId.value, calc.productRowId.value, calc.modelId.value, priceAllowed.value] as const,
  ([orderId, productRowId, modelId, allowed], _, onCleanup) => {
    if (orderId && productRowId && modelId) {
      onCleanup(registerWicketPriceGuard({ orderId, productRowId, modelId }, () => allowed))
    }
  }, { immediate: true, flush: 'sync' })

watch(priceAllowed, allowed => {
  if (!allowed) ++priceAttempt
}, { flush: 'sync' })

watch(() => [loadPending.value, priceAllowed.value, calc.priceDealer.value, calc.priceRetail.value, calc.data.value.some(block => block.blockCode === 'price')] as const,
  ([loading, allowed]) => { if (!loading && !allowed) clearPrice() },
  { immediate: true, flush: 'post' })

async function refreshNavigationPrice(): Promise<void> {
  const attempt = ++priceAttempt
  const generation = initGeneration
  const contextKey = routeContextKey.value
  const current = () => mounted && generation === initGeneration
    && contextKey === routeContextKey.value && attempt === priceAttempt && priceAllowed.value
  clearPrice()
  if (!priceAllowed.value) return
  try {
    const result = await recalculate({ ...calc.getCurrentProductRowContext() }, { silent: true })
    if (current()) calc.updatePriceBlock(result.priceDealer, result.priceRetail)
  } catch {
    // An incomplete configuration may not have a price yet. Navigation stays available.
    if (current()) clearPrice()
  }
}

let fillingConfirmationPending = false
async function goNext() {
  if (fillingConfirmationPending) return
  if (pendingNavigation && isCurrentNavigationAttempt(pendingNavigation)) return
  const next = getNextPage(activePage.value)
  if (next) {
    const previousPage = activePage.value
    const filling = props.route.sections.find(section => section.pages.includes('page2'))
    if (String(calc.modelId.value) === '3' && requiresFillingRecalculation.value && filling?.pages.includes(previousPage) && !filling.pages.includes(next)) {
      if (!filling.validate({ ...sectionState.value, fillingNeedsRecalculation: false }).valid) {
        showWarningModal.value = true
        return
      }
      const generation = initGeneration
      const contextKey = routeContextKey.value
      fillingConfirmationPending = true
      try {
        const response = await saveWicketData({ ...calc.getBaseSavePayload(), confirmFillingRecalculation: true,
          ...(String(calc.modelId.value) === '3' ? { applySharedFenceLaying: true } : {}) })
        if (!mounted || generation !== initGeneration || contextKey !== routeContextKey.value || activePage.value !== previousPage) return
        if (response?.fillingNeedsRecalculation !== false || calc.fillingNeedsRecalculation.value) throw new Error('Confirmation missing')
      } catch {
        if (mounted && generation === initGeneration && contextKey === routeContextKey.value) {
          loadError.value = 'Не удалось подтвердить пересчёт заполнения. Повторите переход.'
          showLoadErrorModal.value = true
        }
        return
      } finally {
        fillingConfirmationPending = false
      }
    }
    switchTo(next)
    if (activePage.value !== previousPage) void refreshNavigationPrice()
  }
}

async function goBack(): Promise<void> {
  const prev = getPrevPage(activePage.value)
  if (prev) await runGuardedNavigation(() => switchTo(prev), 'back')
}
</script>

<template>
  <B24App :locale="ru">
    <B24Modal
      v-model:open="showWarningModal"
      title="Внимание"
      description="Сначала необходимо заполнить предыдущие шаги."
    >
      <template #footer="{ close }">
        <B24Button color="air-primary" @click="close">Понятно</B24Button>
      </template>
    </B24Modal>

    <B24Modal
      v-model:open="showLoadErrorModal"
      title="Ошибка"
      :description="loadError || ''"
    >
      <template #footer="{ close }">
        <B24Button color="air-primary" @click="loadError = null; showLoadErrorModal = false; close()">Понятно</B24Button>
      </template>
    </B24Modal>

    <B24Modal
      v-model:open="showLockConflictModal"
      title="Требуется перезагрузка"
      description="Данные товарной позиции изменились в другой сессии. Перезагрузите расчёт, чтобы продолжить работу."
    >
      <template #footer>
        <B24Button color="air-primary" @click="reloadCalculation">Перезагрузить</B24Button>
      </template>
    </B24Modal>

    <!-- Loading overlay -->
    <div
      v-if="loadPending"
      role="status"
      aria-live="polite"
      class="fixed inset-0 z-[100] flex items-center justify-center bg-gray-100/90"
    >
      <span class="text-gray-600">Загрузка расчёта…</span>
    </div>

    <!-- 3-column layout -->
    <div class="flex h-[calc(100vh-50px)] overflow-hidden bg-gray-100">

      <!-- Backdrop: mobile left menu overlay -->
      <transition name="fade">
        <div
          v-if="isMobile && menuOpen"
          class="fixed inset-0 z-40 bg-black/30"
          @click="menuOpen = false"
        />
      </transition>

      <!-- Backdrop: mobile right summary -->
      <transition name="fade">
        <div
          v-if="isMobile && showSummary"
          class="fixed inset-0 z-40 bg-black/30"
          @click="showSummary = false"
        />
      </transition>

      <!-- Left: Navigation menu (always in flex flow) -->
      <aside
        class="shrink-0 flex flex-col border-r border-gray-200 bg-white overflow-y-auto transition-[width] duration-200"
        :class="(isMobile || menuCollapsed) ? 'w-11' : 'w-52'"
      >
        <div
          class="flex items-center border-b border-gray-200"
          :class="(isMobile || menuCollapsed) ? 'justify-center px-2 py-3' : 'justify-between px-3 py-3'"
        >
          <span
            v-if="!isMobile && !menuCollapsed"
            class="text-xs font-semibold uppercase tracking-wider text-gray-400"
          >Шаги</span>
          <!-- Desktop: collapse toggle -->
          <button
            v-if="!isMobile"
            class="flex items-center justify-center w-5 h-5 rounded text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors cursor-pointer"
            :title="menuCollapsed ? 'Развернуть меню' : 'Свернуть меню'"
            @click="menuCollapsed = !menuCollapsed"
          >
            <svg
              class="w-3.5 h-3.5 transition-transform duration-200"
              :class="menuCollapsed ? 'rotate-180' : ''"
              viewBox="0 0 8 12" fill="none" xmlns="http://www.w3.org/2000/svg"
            >
              <path d="M6 1L2 6L6 11" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </button>
          <!-- Mobile: expand button -->
          <button
            v-else
            class="flex items-center justify-center w-5 h-5 rounded text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors cursor-pointer"
            title="Развернуть меню"
            @click="menuOpen = true"
          >
            <svg class="w-3.5 h-3.5" viewBox="0 0 8 12" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M2 1L6 6L2 11" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </button>
        </div>
        <div class="flex-1 py-2">
          <WicketMenu
            :menu-items="menuItems"
            :active-page="activeMenuPage"
            :visited-pages="visitedPages"
            :is-page-accessible="isMenuPageAccessible"
            :incomplete-pages="incompletePages"
            :filling-needs-recalculation="requiresFillingRecalculation"
            :collapsed="isMobile || menuCollapsed"
            @select="onMenuSelect"
          />
        </div>
      </aside>

      <!-- Mobile: expanded menu overlay (fixed, over content) -->
      <transition name="slide-left">
        <aside
          v-if="isMobile && menuOpen"
          class="fixed inset-y-0 left-0 z-50 w-64 flex flex-col border-r border-gray-200 bg-white shadow-xl overflow-y-auto"
        >
          <div class="flex items-center justify-between px-3 py-3 border-b border-gray-200">
            <span class="text-xs font-semibold uppercase tracking-wider text-gray-400">Шаги</span>
            <button
              class="flex items-center justify-center w-5 h-5 rounded text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors cursor-pointer"
              title="Свернуть меню"
              @click="menuOpen = false"
            >
              <svg class="w-3.5 h-3.5" viewBox="0 0 8 12" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M6 1L2 6L6 11" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            </button>
          </div>
          <div class="flex-1 py-2">
            <WicketMenu
              :menu-items="menuItems"
              :active-page="activeMenuPage"
              :visited-pages="visitedPages"
              :is-page-accessible="isMenuPageAccessible"
              :incomplete-pages="incompletePages"
              :filling-needs-recalculation="requiresFillingRecalculation"
              :collapsed="false"
              @select="onMenuSelect"
            />
          </div>
        </aside>
      </transition>

      <!-- Center: Current form step -->
      <div class="flex min-w-0 flex-1 flex-col bg-gray-50">
        <div v-if="!loadPending && !showSummary"
          class="flex justify-end border-b border-gray-200 px-3 py-2">
          <B24Button label="К заказу" color="air-secondary" data-testid="wizard-order-return"
            :disabled="!isPositiveSafeInteger(calc.orderId.value)" @click="returnToOrder" />
        </div>
        <Teleport :to="sidebarPriceTarget ?? 'body'" :disabled="!showSummary || !sidebarPriceTarget">
          <div class="border-b border-gray-200 bg-white">
            <PricePanel>
              <template v-if="!loadPending" #actions>
                <End :key="routeContextKey" embedded :before-calculate="prepareCalculation" :wizard-section-errors="sectionPriceErrors" />
              </template>
            </PricePanel>
          </div>
        </Teleport>
        <main ref="stepContent" class="wicket-step relative flex-1 overflow-y-auto p-[10px]">
          <component
            v-if="!loadPending && currentComponent"
            :is="currentComponent"
            :key="penCatalogSide"
            v-bind="penCatalogProps"
            ref="activeStepRef"
            @next="goNext"
            @back="goBack"
            @recover="recoverLouverLayout"
            @refresh-price="refreshNavigationPrice"
          />
        </main>
      </div>

      <!-- Toggle button for right panel (fixed, не скроллится) -->
      <button
        v-if="!loadPending"
        class="fixed top-1/2 -translate-y-1/2 z-10 flex items-center justify-center w-5 h-12 bg-white border border-gray-200 rounded-l-md shadow-sm text-gray-400 hover:text-gray-600 hover:bg-gray-50 transition-colors cursor-pointer transition-[right] duration-200"
        :style="{ right: isMobile && showSummary ? '320px' : showSummary ? '430px' : '0' }"
        :title="showSummary ? 'Скрыть сводку' : 'Показать сводку'"
        @click="showSummary = !showSummary"
      >
        <svg
          class="w-3 h-3 transition-transform duration-200"
          :class="showSummary ? '' : 'rotate-180'"
          viewBox="0 0 6 10" fill="none" xmlns="http://www.w3.org/2000/svg"
        >
          <path d="M1 1L5 5L1 9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </button>

      <!-- Right: Calculation summary -->
      <aside
        class="flex flex-col border-l border-gray-200 bg-white overflow-y-auto"
        :class="isMobile
          ? ['fixed top-[50px] bottom-0 right-0 z-50 w-80 shadow-xl transition-transform duration-200', showSummary ? 'translate-x-0' : 'translate-x-full']
          : ['shrink-0 w-[430px]', showSummary ? '' : 'hidden']
        "
      >
        <div class="flex-1">
          <div v-if="!loadPending"
            class="sticky top-0 z-10 flex justify-center border-b border-gray-200 bg-white px-3 py-2">
            <B24Button v-if="showSummary" label="К заказу" color="air-secondary"
              class="w-full justify-center" data-testid="wizard-order-return"
              :disabled="!isPositiveSafeInteger(calc.orderId.value)" @click="returnToOrder" />
          </div>
          <div ref="sidebarPriceTarget" />
          <DrawingPanel />
          <CalculateTable
            :block-order="summaryBlockOrder"
            :closable="isMobile"
            @close="showSummary = false"
          />
        </div>
      </aside>

    </div>
  </B24App>
</template>

<style scoped>
.wicket-step:has(.filling-table-scroll),
.wicket-step :deep(:has(.filling-table-scroll)) {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.wicket-step :deep(:has(.filling-table-scroll)),
.wicket-step :deep(.filling-table-scroll) {
  flex: 1 1 0;
}

.wicket-step :deep(:has(.filling-table-scroll) > :not(.filling-table-scroll, :has(.filling-table-scroll))) {
  flex-shrink: 0;
}

.wicket-step :deep(.filling-table-scroll) {
  min-height: min(8rem, 35vh);
  overflow: auto;
}

.wicket-step :deep(.filling-table-scroll thead) {
  position: sticky;
  top: 0;
  z-index: 9;
}


.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

.slide-left-enter-active,
.slide-left-leave-active {
  transition: transform 0.2s ease;
}
.slide-left-enter-from,
.slide-left-leave-to {
  transform: translateX(-100%);
}
</style>
