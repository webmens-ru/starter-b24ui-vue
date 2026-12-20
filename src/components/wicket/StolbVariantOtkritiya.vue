<script setup lang="ts">
import { useWicketDrawingPreview } from './drawing/wicketDrawingPreview'
import { ref, watch, computed, onMounted, onBeforeUnmount } from 'vue'

import { useCalculation } from '../../composables/useCalculation'
import {
  getAssortmentStolb,
  getOpeningOptions,
  getPolozhenieJumper,
  getAssortmentJumper,
  saveWicketData,
  recalculate,
} from '../../app/api/wicket'
import type { JumperOption, OpeningOption, PipeOption } from '../../app/api/wicket'
import { parsePipeProfileDescriptor, type PipeProfileDescriptor, type PipeProfileProblem } from '../../app/api/pipeProfiles'
import { parseOpeningOrientation } from './openingOrientation'
import { useWicketStepDraft } from './wicketStepDraft'
import { createStepLeaveAttempt } from './stepLeaveAttempt'
import { clearedGeometryLaying, acknowledgeGeometryLayingReset, canonicalGeometryNumber } from './geometryFillingReset'

const emit = defineEmits<{
  (e: 'next'): void
  (e: 'back'): void
}>()

const calc = useCalculation()
const saving = ref(false)
let geometryReady = false
const context = { orderId: calc.orderId.value, productRowId: calc.productRowId.value, modelId: calc.modelId.value }
let disposed = false
let editVersion = 0
function isCurrent() {
  return !disposed && calc.orderId.value === context.orderId
    && calc.productRowId.value === context.productRowId && calc.modelId.value === context.modelId
}
onBeforeUnmount(() => { disposed = true })

// ─── Модальное окно ───────────────────────────────────────────────────────────
const saveError = ref('')
const submitted = ref(false)



// ─── Столбы ──────────────────────────────────────────────────────────────────
const stolbOptions      = ref<PipeOption[]>([])
const postsChoice = ref<0 | 1 | 'special' | null>(null)
const specialPostsNote = ref('')
const postsNoteError = ref(false)
const effectivePosts = computed(() => postsChoice.value === 'special' ? 0 : postsChoice.value)
const stolbId          = ref<string>('')
const showStolbList = computed(() => postsChoice.value === 1)
const stolbLoading = ref(true)
const stolbError = ref('')

// ─── Вариант открытия ────────────────────────────────────────────────────────
const openingOptionId = ref<number | null>(null)
const availableOpeningOptions = ref<OpeningOption[]>([])
const openingCatalogProblems = ref<Array<{ id: number; message: string }>>([])
const openingLoading = ref(true)
const openingLoadError = ref('')
const selectedOpening = computed(() => availableOpeningOptions.value.find(option => option.id === openingOptionId.value))
const openingProblem = computed(() => {
  if (openingLoading.value) return 'Варианты открытия загружаются.'
  if (openingLoadError.value) return openingLoadError.value
  if (openingOptionId.value === null || selectedOpening.value) return ''
  return calc.openingOrientationProblem.value?.message
    || openingCatalogProblems.value.find(problem => problem.id === openingOptionId.value)?.message
    || 'Выбранный вариант открытия недоступен. Выберите действующий вариант.'
})
const openingOptions = computed(() => {
  const items = availableOpeningOptions.value.map(option => ({ id: option.id, label: option.name, img: option.pathPhoto, available: true }))
  if (openingOptionId.value !== null && !selectedOpening.value) {
    items.push({ id: openingOptionId.value, label: calc.openingOptionName.value || 'Сохранённый вариант открытия', img: calc.openingOptionPathPhoto.value, available: false })
  }
  return items
})

function syncOpeningFields() {
  const option = selectedOpening.value
  calc.openingOptionId.value = openingOptionId.value
  calc.openingOptionName.value = option?.name ?? ''
  calc.openingOptionPathPhoto.value = option?.pathPhoto ?? ''
  calc.openingOrientation.value = option ? parseOpeningOrientation(option) : null
  calc.openingOrientationProblem.value = null
}

async function loadOpeningOptions() {
  try {
    const response = await getOpeningOptions()
    if (!isCurrent()) return
    availableOpeningOptions.value = response.options
    openingCatalogProblems.value = response.problems
  } catch {
    openingLoadError.value = 'Не удалось загрузить варианты открытия. Повторите загрузку страницы.'
  } finally {
    openingLoading.value = false
  }
}

// ─── Перемычка ───────────────────────────────────────────────────────────────
const showPeremichka = computed(() => openingOptionId.value !== null)
const peremichkaOptions = ref<JumperOption[]>([])
const peremichkaPolozheniyeId = ref<string>('')
const selectedJumper = computed(() => peremichkaOptions.value.find(option => String(option.id) === peremichkaPolozheniyeId.value))
const showSortament = computed(() => selectedJumper.value?.hasJumper === true)
const missingJumper = computed(() => !!selectedOpening.value && !jumperLoading.value && !jumperError.value && !selectedJumper.value)
const jumperLoading = ref(false)
const jumperError = ref('')
const sortamentLoading = ref(false)
const sortamentError = ref('')
const jumperProblem = computed(() => {
  if (jumperLoading.value) return ''
  if (jumperError.value) return jumperError.value
  if (selectedJumper.value?.placement === 'behind' && !selectedOpening.value?.opensOutward) return 'Перемычка за створкой доступна только при открывании наружу.'
  if (!peremichkaPolozheniyeId.value || selectedJumper.value) return ''
  return calc.jumperPlacementProblem.value?.message || 'Сохранённая перемычка недоступна. Выберите действующее положение.'
})
const sortamentOptions       = ref<PipeOption[]>([])
const assortmentJumperId      = ref<string>('')
const draft = useWicketStepDraft(context, 'page5', {
  postsChoice, specialPostsNote, stolbId, openingOptionId, peremichkaPolozheniyeId, assortmentJumperId,
})
const correctedPostsPresence = ref(false)

// Формат для B24SelectMenu: { id, label }
function pipeItems(options: PipeOption[], id: string, name: string) {
  const items = options.map(o => ({ id: String(o.id), label: o.name, disabled: o.disabled }))
  if (id && !options.some(o => String(o.id) === id)) {
    items.push({ id, label: name || 'Сохранённая труба', disabled: true })
  }
  return items
}
const selectMenuUi = {
  base: 'aria-invalid:ring-red-500 hover:aria-invalid:ring-red-500 focus-visible:aria-invalid:ring-red-500 data-[state=open]:aria-invalid:ring-red-500',
  content: 'w-[var(--reka-combobox-trigger-width)]',
  viewport: 'w-full',
}
const stolbSelectItems = computed(() => pipeItems(stolbOptions.value, stolbId.value, calc.stolbName.value))
const peremichkaSelectItems = computed(() => {
  const items = peremichkaOptions.value.map(o => ({ id: String(o.id), label: o.name, disabled: false }))
  if (peremichkaPolozheniyeId.value && !selectedJumper.value) {
    items.push({ id: peremichkaPolozheniyeId.value, label: calc.peremichkaPolozheniyeName.value || 'Сохранённая перемычка', disabled: true })
  }
  return items
})
const sortamentSelectItems = computed(() => pipeItems(sortamentOptions.value, assortmentJumperId.value, calc.peremichkaSortamentName.value ?? ''))

function pipeDescriptor(options: PipeOption[], id: string, savedProblem: PipeProfileProblem | null): PipeProfileDescriptor {
  if (!id) return { profile: null, profileProblem: { code: 'missing', message: 'Выберите необходимую трубу.' } }
  const item = options.find(o => String(o.id) === id)
  if (!item) return { profile: null, profileProblem: savedProblem ?? { code: 'unavailable', message: 'Выбранная труба недоступна. Выберите действующую.' } }
  return parsePipeProfileDescriptor(item.disabled ? null : item.profile, item.profileProblem)
}
const postDescriptor = computed(() => pipeDescriptor(stolbOptions.value, stolbId.value, calc.postProfileProblem.value))
const jumperDescriptor = computed(() => pipeDescriptor(sortamentOptions.value, assortmentJumperId.value, calc.jumperProfileProblem.value))
const postProfileProblem = computed(() => postsChoice.value === 1 && !stolbLoading.value && !stolbError.value ? postDescriptor.value.profileProblem?.message ?? '' : '')
const jumperProfileProblem = computed(() => showSortament.value && !sortamentLoading.value && !sortamentError.value ? jumperDescriptor.value.profileProblem?.message ?? '' : '')
const missingJumperPipe = computed(() => showSortament.value && !sortamentLoading.value && !sortamentError.value && !jumperDescriptor.value.profile)

useWicketDrawingPreview(() => {
  const opening = selectedOpening.value
  const jumper = selectedJumper.value
  const sameJumper = peremichkaPolozheniyeId.value === String(calc.peremichkaPolozheniyeId.value ?? '')
  const jumperPlacement = jumper?.placement ?? (sameJumper ? calc.jumperPlacement.value : null)
  const post = postsChoice.value === 1
    ? stolbLoading.value && stolbId.value === String(calc.stolbId.value)
      ? { profile: calc.postProfile.value, profileProblem: calc.postProfileProblem.value }
      : postDescriptor.value
    : { profile: null, profileProblem: null }
  const jumperPipe = showSortament.value
    ? sortamentLoading.value && assortmentJumperId.value === String(calc.assortmentJumperId.value)
      ? { profile: calc.jumperProfile.value, profileProblem: calc.jumperProfileProblem.value }
      : jumperDescriptor.value
    : { profile: calc.jumperProfile.value, profileProblem: calc.jumperProfileProblem.value }

  return {
    hasStolby: effectivePosts.value,
    postsPresenceProblem: correctedPostsPresence.value ? null : calc.postsPresenceProblem.value,
    openingOrientation: opening ? parseOpeningOrientation(opening) :
      openingOptionId.value === calc.openingOptionId.value ? calc.openingOrientation.value : null,
    jumperPlacement,
    jumperPlacementProblem: !jumper && sameJumper ? calc.jumperPlacementProblem.value : null,
    postProfile: post.profile,
    postProfileProblem: post.profileProblem,
    jumperProfile: jumperPlacement === 'none' ? null : jumperPipe.profile,
    jumperProfileProblem: jumperPlacement === 'none' ? null : jumperPipe.profileProblem,
  }
})

function syncPostProfile() {
  const post = postsChoice.value === 1 ? postDescriptor.value : { profile: null, profileProblem: null }
  calc.postProfile.value = post.profile
  calc.postProfileProblem.value = post.profileProblem
}

function syncJumperProfile() {
  const jumper = showSortament.value ? jumperDescriptor.value : { profile: null, profileProblem: null }
  calc.jumperProfile.value = jumper.profile
  calc.jumperProfileProblem.value = jumper.profileProblem
}

function syncPipeProfiles() {
  syncPostProfile()
  syncJumperProfile()
}

// ─── Загрузка данных ─────────────────────────────────────────────────────────
async function loadStolbOptions() {
  try {
    const res = await getAssortmentStolb(calc.modelId.value)
    if (!isCurrent()) return
    stolbOptions.value = res.assortmentPipe
  } catch (e) {
    if (isCurrent()) stolbError.value = 'Не удалось загрузить варианты труб для столбов.'
  } finally {
    if (isCurrent()) stolbLoading.value = false
  }
}

let openingRequestVersion = 0
async function loadPolozhenieOptions(openingId: number): Promise<boolean> {
  const version = ++openingRequestVersion
  jumperLoading.value = true
  jumperError.value = ''
  try {
    const res = await getPolozhenieJumper(calc.modelId.value, openingId)
    if (!isCurrent() || version !== openingRequestVersion || openingId !== openingOptionId.value) return false
    peremichkaOptions.value = res.availablePolozheniyeJumper
    return true
  } catch (e) {
    if (isCurrent() && version === openingRequestVersion) jumperError.value = 'Не удалось загрузить положения перемычки.'
    return false
  } finally {
    if (isCurrent() && version === openingRequestVersion) jumperLoading.value = false
  }
}

let sortamentRequestVersion = 0
async function loadSortamentOptions(): Promise<boolean> {
  const version = ++sortamentRequestVersion
  const selectedId = peremichkaPolozheniyeId.value
  sortamentLoading.value = true
  sortamentError.value = ''
  try {
    const res = await getAssortmentJumper(calc.modelId.value)
    if (!isCurrent() || version !== sortamentRequestVersion || selectedId !== peremichkaPolozheniyeId.value) return false
    sortamentOptions.value = res.assortmentJumper
    return true
  } catch (e) {
    if (isCurrent() && version === sortamentRequestVersion) sortamentError.value = 'Не удалось загрузить варианты труб для перемычки.'
    return false
  } finally {
    if (isCurrent() && version === sortamentRequestVersion) sortamentLoading.value = false
  }
}

// ─── Обработчики ─────────────────────────────────────────────────────────────
function onNalichieChange() {
  correctedPostsPresence.value = true
  specialPostsNote.value = ''
  postsNoteError.value = false
}

async function onOpeningOptionChange() {
  if (!isCurrent() || openingOptionId.value === null || openingProblem.value) return
  ++sortamentRequestVersion
  sortamentLoading.value = false
  sortamentError.value = ''
  assortmentJumperId.value = ''
  peremichkaOptions.value = []
  sortamentOptions.value = []
  peremichkaPolozheniyeId.value = ''
  await loadPolozhenieOptions(openingOptionId.value)
}

async function onPolozhenieChange() {
  if (!isCurrent()) return
  ++sortamentRequestVersion
  sortamentLoading.value = false
  sortamentError.value = ''
  sortamentOptions.value = []
  assortmentJumperId.value = ''
  if (showSortament.value) await loadSortamentOptions()
}

// ─── Синхронизация + сохранение ──────────────────────────────────────────────
function syncPostFields() {
  calc.hasStolby.value = effectivePosts.value
  calc.specialPostsConfiguration.value = postsChoice.value === 'special'
  calc.specialPostsNote.value = effectivePosts.value === 0 ? specialPostsNote.value.trim() : ''
  calc.nalichieStolbovName.value = postsChoice.value === 'special' ? 'Особая конфигурация'
    : postsChoice.value === 1 ? 'Со столбами' : postsChoice.value === 0 ? 'Без столбов' : ''

  if (postsChoice.value === 1) {
    const previousName = String(calc.stolbId.value) === stolbId.value ? calc.stolbName.value : ''
    calc.stolbId.value   = stolbId.value
    const item = stolbOptions.value.find(i => String(i.id) === stolbId.value)
    calc.stolbName.value = item?.name ?? previousName
  } else {
    calc.stolbId.value   = ''
    calc.stolbName.value = ''
  }

  syncPostProfile()
}

function syncJumperFields() {
  calc.peremichkaPolozheniyeId.value = peremichkaPolozheniyeId.value
  const polItem = peremichkaOptions.value.find(i => String(i.id) === peremichkaPolozheniyeId.value)
  calc.peremichkaPolozheniyeName.value = polItem?.name ?? ''
  calc.jumperPlacement.value = polItem?.placement ?? null
  calc.jumperPlacementProblem.value = null

  if (polItem?.hasJumper) {
    const previousName = String(calc.assortmentJumperId.value) === assortmentJumperId.value ? calc.peremichkaSortamentName.value : null
    calc.assortmentJumperId.value = assortmentJumperId.value || null
    const sortItem = sortamentOptions.value.find(i => String(i.id) === assortmentJumperId.value)
    calc.peremichkaSortamentName.value = sortItem?.name ?? previousName
  } else {
    calc.assortmentJumperId.value       = null
    calc.peremichkaSortamentName.value = null
  }
  syncJumperProfile()
}

function syncCalcFields() {
  syncPostFields()
  syncOpeningFields()
  syncJumperFields()
}

function buildBlock() {
  const params: { paramCode?: string; name: string; value: string }[] = [
    { paramCode: 'postsPresence', name: 'Наличие столбов', value: calc.nalichieStolbovName.value },
  ]
  if (postsChoice.value === 1 && calc.stolbName.value) {
    params.push({ paramCode: 'postProfile', name: 'Профиль столбов', value: calc.stolbName.value })
  }
  if (calc.openingOptionName.value) {
    params.push({ paramCode: 'openingOption', name: 'Вариант открытия', value: calc.openingOptionName.value })
  }
  if (calc.peremichkaPolozheniyeName.value) {
    params.push({ paramCode: 'jumperPlacement', name: 'Положение перемычки', value: calc.peremichkaPolozheniyeName.value })
  }
  if (calc.peremichkaSortamentName.value) {
    params.push({ paramCode: 'jumperProfile', name: 'Профиль перемычки', value: calc.peremichkaSortamentName.value })
  }
  calc.updateOrCreateBlock('postsOpeningJumper', params, 'Столбы / вариант открытия / перемычка')
}

function selectionProblem(): string {
  const jumperIssue = jumperLoading.value ? 'Положения перемычки загружаются.' : jumperProblem.value
  return openingProblem.value || (openingOptionId.value === null ? '' : jumperIssue)
    || (postsChoice.value === 1 ? (stolbLoading.value ? 'Загружаем варианты труб для столбов.' : stolbError.value) : '')
    || (showSortament.value ? (sortamentLoading.value ? 'Загружаем варианты труб для перемычки.' : sortamentError.value) : '')
    || (correctedPostsPresence.value ? '' : calc.postsPresenceProblem.value?.message) || ''
}

function isComplete(): boolean {
  return postsChoice.value !== null && !!selectedOpening.value && !!selectedJumper.value
    && (effectivePosts.value === 0 || postDescriptor.value.profile !== null)
    && (!showSortament.value || jumperDescriptor.value.profile !== null)
}

function geometry(): string {
  const hasJumper = selectedJumper.value?.hasJumper ?? (calc.jumperPlacement.value !== null && calc.jumperPlacement.value !== 'none')
  return JSON.stringify([
    effectivePosts.value,
    postsChoice.value === 1 ? canonicalGeometryNumber(stolbId.value) : null,
    canonicalGeometryNumber(openingOptionId.value),
    selectedJumper.value?.placement ?? calc.jumperPlacement.value,
    hasJumper ? canonicalGeometryNumber(assortmentJumperId.value) : null,
  ])
}
let savedGeometry = ''
watch([postsChoice, specialPostsNote, stolbId, openingOptionId, peremichkaPolozheniyeId, assortmentJumperId], () => {
  if (geometryReady && isCurrent()) ++editVersion
}, { flush: 'sync' })

async function save(version = editVersion): Promise<boolean> {
  if (saving.value || !isCurrent() || version !== editVersion) return false
  if (effectivePosts.value === 0 && !specialPostsNote.value.trim()) return false
  saveError.value = ''
  const problem = selectionProblem()
  if (problem) {
    saveError.value = problem
    return false
  }
  const requestGeometry = geometry()
  const clearLaying = String(calc.modelId.value) === '3' && requestGeometry !== savedGeometry
  saving.value = true

  try {
    await saveWicketData({
      ...calc.getBaseSavePayload(),
      ...(effectivePosts.value === null ? {} : { hasStolby: effectivePosts.value }),
      specialPostsConfiguration: postsChoice.value === 'special' ? 1 : 0,
      specialPostsNote: effectivePosts.value === 0 ? specialPostsNote.value.trim() || null : null,
      stolbId: postsChoice.value === 1 ? stolbId.value || null : null,
      openingOptionId: openingOptionId.value,
      peremichkaPolozheniyeId: peremichkaPolozheniyeId.value || null,
      assortmentJumperId: showSortament.value ? assortmentJumperId.value || null : null,
      ...(clearLaying ? clearedGeometryLaying : {}),
    })
  } catch (e) {
    console.warn('saveWicketData:', e)
    if (isCurrent() && version === editVersion) saveError.value = 'Не удалось сохранить выбранную конфигурацию. Повторите попытку.'
    return false
  } finally {
    saving.value = false
  }

  if (!isCurrent() || version !== editVersion) return false
  syncCalcFields()
  if (correctedPostsPresence.value) calc.postsPresenceProblem.value = null
  buildBlock()
  savedGeometry = requestGeometry
  if (clearLaying) {
    calc.markFillingForRecalculation()
    acknowledgeGeometryLayingReset(calc)
  }
  if (calc.priceRetail.value && isComplete()) {
    try {
      const result = await recalculate({
        orderId: Number(calc.number.value),
        productRowId: calc.getCurrentProductRowContext().productRowId,
        productType:       calc.productType.value,
        model:              calc.model.value,
        modelId:           calc.modelId.value,
      })
      if (isCurrent() && version === editVersion) calc.updatePriceBlock(result.priceDealer, result.priceRetail)
    } catch (e) {
      console.warn('recalculate:', e)
    }
  }
  return isCurrent() && version === editVersion
}

// ─── Кнопка «Далее» ──────────────────────────────────────────────────────────
const missingPostsNote = computed(() => effectivePosts.value === 0 && !specialPostsNote.value.trim())
const stepValid = computed(() => !missingPostsNote.value && !selectionProblem()
  && !postProfileProblem.value && !jumperProfileProblem.value && isComplete())

async function validateAndSave(): Promise<boolean> {
  if (!isCurrent()) return false
  postsNoteError.value = missingPostsNote.value
  if (postsNoteError.value) return false
  submitted.value = true
  if (!stepValid.value) return false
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
  const mountingVersion = editVersion
  calc.setActivePage('page5')

  // Восстанавливаем сохранённые значения
  // Важно: восстанавливаем через hasStolby (1/0), а не через nalichieStolbovName,
  // потому что бэкенд возвращает 'Есть'/'Нет', а компонент использует 'Со столбами'/'Без столбов'
  postsChoice.value = calc.specialPostsConfiguration.value ? 'special' : calc.hasStolby.value
  specialPostsNote.value = calc.specialPostsNote.value
  stolbId.value = String(calc.stolbId.value || '')
  peremichkaPolozheniyeId.value = String(calc.peremichkaPolozheniyeId.value || '')
  assortmentJumperId.value = String(calc.assortmentJumperId.value || '')
  if (calc.openingOptionId.value !== null) {
    openingOptionId.value = calc.openingOptionId.value
  }

  savedGeometry = geometry()
  const savedPosts = postsChoice.value
  draft.restore()
  correctedPostsPresence.value = postsChoice.value !== savedPosts
  geometryReady = true
  await Promise.all([loadStolbOptions(), loadOpeningOptions()])
  if (!isCurrent() || mountingVersion !== editVersion) return

  if (selectedOpening.value && !openingProblem.value) {
    if (!await loadPolozhenieOptions(selectedOpening.value.id)) return
    if (showSortament.value) {
      await loadSortamentOptions()
    }
  }
  if (!isCurrent() || mountingVersion !== editVersion) return
  if (!draft.hasChanges()) {
    if (selectedOpening.value) syncOpeningFields()
    syncPipeProfiles()
  }
})
</script>

<template>
  <div class="flex flex-col gap-4">

    <!-- Заголовок + кнопки -->
    <div class="sticky-header-fill sticky top-0 z-10 pb-2 bg-gray-50 border-b border-gray-200 flex items-center justify-between flex-wrap gap-2">
      <B24Button label="Назад"  color="air-secondary" @click="emit('back')" />
      <span class="text-2xl font-bold flex-1 text-center">Столбы / Вариант открытия / Перемычка</span>
      <B24Button label="Далее" :disabled="saving || !stepValid"  color="air-secondary" @click="handleNext" />
    </div>

    <p v-if="saveError" data-testid="posts-save-error" role="alert" class="text-sm text-red-600">{{ saveError }}</p>

    <div class="flex flex-col gap-6" style="padding-inline: 4px;">

      <!-- Наличие столбов -->
      <div class="flex flex-col items-start gap-3 w-full">
        <div class="stolb-grid wicket-choice-group" :data-missing-choice="postsChoice === null || undefined">
          <label class="lock-card">
            <input
              v-model="postsChoice"
              type="radio"
              :value="1"
              class="sr-only"
              @change="onNalichieChange"
            />
            <div class="card-content">
              <span class="block font-semibold text-center">Столбы исполнителя стандартные</span>
            </div>
          </label>
          <label class="lock-card">
            <input v-model="postsChoice" type="radio" value="special" class="sr-only" @change="onNalichieChange" />
            <div class="card-content">
              <span class="block font-semibold text-center">Столбы исполнителя нестандартные</span>
            </div>
          </label>
          <label class="lock-card">
            <input
              v-model="postsChoice"
              type="radio"
              :value="0"
              class="sr-only"
              @change="onNalichieChange"
            />
            <div class="card-content">
              <span class="block font-semibold text-center">Без столбов</span>
            </div>
          </label>
        </div>
        <p v-if="calc.postsPresenceProblem.value" role="alert" class="text-red-600">{{ calc.postsPresenceProblem.value.message }}</p>
        <p v-else-if="submitted && postsChoice === null" role="alert" class="text-red-600">Выберите наличие столбов</p>
        <div v-if="effectivePosts === 0" class="w-full space-y-2">
          <label for="specialPostsNote" class="block text-sm font-semibold wicket-field-heading">Примечание</label>
          <textarea
            id="specialPostsNote"
            :placeholder="postsChoice === 'special' ? 'Укажите размеры, профиль и особенности изготовления нестандартных столбов' : 'Укажите, к чему и как крепить калитку'"
            v-model="specialPostsNote"
            required
            :aria-invalid="!specialPostsNote.trim()"
            @input="postsNoteError = false"
            rows="3"
            maxlength="1000"
            class="block w-full rounded border border-gray-300 bg-white px-3 py-2 aria-invalid:border-red-500"
          />
          <p v-if="postsNoteError" role="alert" class="text-sm text-red-500">Заполните примечание</p>
        </div>
        <div v-show="showStolbList" class="stolb-select-wrap">
          <span class="text-sm font-semibold whitespace-nowrap wicket-field-heading">Столб</span>
          <div class="select-full-width">
            <B24SelectMenu
              v-model="stolbId"
              :b24ui="selectMenuUi"
              :content="{ align: 'start' }"
              :aria-invalid="!stolbId"
              value-key="id"
              :items="stolbSelectItems"
              placeholder="Выберите столб"
              class="w-full"

            />
          </div>
        </div>
      </div>

      <p v-if="showStolbList && (stolbError || postProfileProblem)" role="alert" class="text-red-600">{{ stolbError || postProfileProblem }}</p>
      <p v-else-if="submitted && showStolbList && !stolbLoading && !postDescriptor.profile" role="alert" class="text-red-600">Выберите трубу столба</p>

      <!-- Вариант открытия -->
      <div class="opening-grid" :data-missing-choice="!selectedOpening || undefined">
        <label
          v-for="opt in openingOptions"
          :key="opt.id"
          class="lock-card"
        >
          <input
            v-model="openingOptionId"
            type="radio"
            :value="opt.id"
            :disabled="openingLoading || !opt.available"
            class="sr-only"
            @change="onOpeningOptionChange"
          />
          <div class="card-content">
            <img
              v-if="opt.img"
              :src="opt.img"
              :alt="opt.label"
              class="w-full h-[140px] object-contain mb-2"
            />
            <span class="block text-sm font-semibold text-center">{{ opt.label }}</span>
          </div>
        </label>
      </div>

      <p v-if="openingProblem" role="alert" class="text-red-600">{{ openingProblem }}</p>
      <p v-else-if="submitted && !selectedOpening" data-testid="opening-choice-error" role="alert" class="text-red-600">Выберите вариант открытия</p>

      <!-- Перемычка -->
      <div v-show="showPeremichka" class="flex flex-col items-start gap-2 w-full">
        <div class="peremichka-select-wrap">
          <span class="text-sm font-semibold whitespace-nowrap wicket-field-heading">Перемычка</span>
          <div class="select-full-width">
            <B24SelectMenu
              v-model="peremichkaPolozheniyeId"
              :b24ui="selectMenuUi"
              :content="{ align: 'start' }"
              :aria-invalid="missingJumper"
              value-key="id"
              :items="peremichkaSelectItems"
              placeholder="Выберите перемычку"
              :disabled="jumperLoading || !!openingProblem"
              class="w-full"
              @update:model-value="onPolozhenieChange"
            />
          </div>
        </div>
        <p v-if="jumperProblem" role="alert" class="text-red-600">{{ jumperProblem }}</p>
        <p v-else-if="missingJumper" role="alert" class="text-red-600">Выберите положение перемычки</p>
        <div v-show="showSortament" class="peremichka-select-wrap">
          <span class="text-sm font-semibold whitespace-nowrap wicket-field-heading">Труба</span>
          <div class="select-full-width">
            <B24SelectMenu
              v-model="assortmentJumperId"
              :b24ui="selectMenuUi"
              :content="{ align: 'start' }"
              :aria-invalid="missingJumperPipe"
              value-key="id"
              :items="sortamentSelectItems"
              placeholder="Выберите трубу"
              class="w-full"

            />
          </div>
        </div>
        <p v-if="showSortament && (sortamentError || jumperProfileProblem)" role="alert" class="text-red-600">{{ sortamentError || jumperProfileProblem }}</p>
        <p v-else-if="missingJumperPipe" role="alert" class="text-red-600">Выберите трубу для перемычки</p>
      </div>

    </div>
  </div>
</template>

<style scoped>
.stolb-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  padding: 4px;
  width: 100%;
  max-width: 308px;
  margin-inline: auto;
  font-size: 14px;
}

@media (min-width: 640px) {
  .stolb-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    max-width: 932px;
  }
}

.stolb-select-wrap {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  width: 100%;
}


.peremichka-select-wrap {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  width: 100%;
}

.opening-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 12px;
  padding: 4px;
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

.lock-card:has(input[type="radio"]:checked) {
  border-color: #3b82f6;
  box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.15);
  background: #eff6ff;
}

.card-content {
  padding: 12px;
  background: transparent;
  transition: background 0.15s ease;
}

.lock-card:has(input[type="radio"]:checked) .card-content {
  background: #eff6ff;
}
</style>
