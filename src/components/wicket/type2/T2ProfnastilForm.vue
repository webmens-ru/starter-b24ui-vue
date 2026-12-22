<script setup lang="ts">
import { formatMaterialThickness } from '../../../app/millimeterPresentation'
import { useWicketDrawingPreview } from '../drawing/wicketDrawingPreview'
import { loadMaterialTable } from '../shared/materialTableSort'
import { useWicketStepDraft } from '../wicketStepDraft'
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import {
  getType2ProfnastilFormOptions,
  getProfnastilTable,
  getProfnastilColors,
  type ProfnastilRow,
  type SidingPagination,
  saveWicketData,
  type ProfnastilFormOptions,
} from '../../../app/api/wicket'
import type { ProfnastilCoatingOption } from '../../../app/api/wicket.types'
import { parseFillingDrawingDescriptor } from '../../../app/api/fillingDrawingProfiles'
import { useCalculation } from '../../../composables/useCalculation'
import ProfnastilMaterialTable from '../shared/ProfnastilMaterialTable.vue'
import T2ProfnastilFields from './T2ProfnastilFields.vue'
import { getPrintechSelectItems, getProfnastilColorMode } from './type2ProfnastilForm'

const props = defineProps<{ side: 'facade' | 'yard'; tableMode?: boolean }>()
const calc = useCalculation()
const options = ref<ProfnastilFormOptions>({
  profiles: [],
  coatings: [],
  manufacturers: [],
  colors: [],
})
const tableRows = ref<ProfnastilRow[]>([])
const tableFilters = ref({ profnastilForm: [] as string[], materials: [] as string[], typeOfCoating: [] as string[] })
const tablePagination = ref<SidingPagination>({ page: 1, pageSize: 100, pageCount: 1, totalCount: 0 })
const tableLoading = ref(false)
const tableError = ref('')
let tableRevision = 0
const loading = ref(false)
const paletteLoading = ref(false)
let paletteRevision = 0
const loaded = ref(false)
const loadError = ref('')
const selectionEdited = ref(false)
const materialPaletteSelection = ref(false)
const submitted = ref(false)
let requestRevision = 0
let disposed = false
const contextKey = computed(() => JSON.stringify([calc.orderId.value, calc.productRowId.value, calc.modelId.value, props.side,
  props.side === 'facade' ? calc.materialFacadeGlob.value : calc.materialYardGlob.value]))
onBeforeUnmount(() => { disposed = true; requestRevision++; tableRevision++; paletteRevision++ })

const isFacade = computed(() => props.side === 'facade')
const local = {
  coatingFacadeHex: ref(calc.coatingFacadeHex.value),
  coatingFacadeImage: ref(calc.coatingFacadeImage.value),
  coatingYardHex: ref(calc.coatingYardHex.value),
  coatingYardImage: ref(calc.coatingYardImage.value),
  colorFacade: ref(calc.colorFacade.value),
  colorFacadeHex: ref(calc.colorFacadeHex.value),
  colorFacadeId: ref(calc.colorFacadeId.value),
  colorFacadeImage: ref(calc.colorFacadeImage.value),
  colorYard: ref(calc.colorYard.value),
  colorYardHex: ref(calc.colorYardHex.value),
  colorYardId: ref(calc.colorYardId.value),
  colorYardImage: ref(calc.colorYardImage.value),
  fillingProfileFacade: ref(calc.fillingProfileFacade.value),
  fillingProfileFacadeProblem: ref(calc.fillingProfileFacadeProblem.value),
  fillingProfileYard: ref(calc.fillingProfileYard.value),
  fillingProfileYardProblem: ref(calc.fillingProfileYardProblem.value),
  idFacade: ref(calc.idFacade.value),
  idYard: ref(calc.idYard.value),
  manufacturerFacadeId: ref(calc.manufacturerFacadeId.value),
  manufacturerYardId: ref(calc.manufacturerYardId.value),
  materialFacade: ref(calc.materialFacade.value),
  materialSupplierFacade: ref(calc.materialSupplierFacade.value),
  materialSupplierYard: ref(calc.materialSupplierYard.value),
  materialYard: ref(calc.materialYard.value),
  profileTypeFacadeId: ref(calc.profileTypeFacadeId.value),
  profileTypeYardId: ref(calc.profileTypeYardId.value),
  reliefFacadeAcrossMode: ref(calc.reliefFacadeAcrossMode.value),
  reliefFacadeAlongMode: ref(calc.reliefFacadeAlongMode.value),
  reliefFacadeImage: ref(calc.reliefFacadeImage.value),
  reliefYardAcrossMode: ref(calc.reliefYardAcrossMode.value),
  reliefYardAlongMode: ref(calc.reliefYardAlongMode.value),
  reliefYardImage: ref(calc.reliefYardImage.value),
  thicknessFacade: ref(calc.thicknessFacade.value),
  thicknessYard: ref(calc.thicknessYard.value),
  typeOfCoatingFacade: ref(calc.typeOfCoatingFacade.value),
  typeOfCoatingFacadeId: ref(calc.typeOfCoatingFacadeId.value),
  typeOfCoatingYard: ref(calc.typeOfCoatingYard.value),
  typeOfCoatingYardId: ref(calc.typeOfCoatingYardId.value),
}
useWicketDrawingPreview(() => props.side === 'facade' ? {
  coatingFacadeHex: local.coatingFacadeHex.value,
  coatingFacadeImage: local.coatingFacadeImage.value,
  colorFacade: local.colorFacade.value,
  colorFacadeHex: local.colorFacadeHex.value,
  colorFacadeImage: local.colorFacadeImage.value,
  fillingProfileFacade: local.fillingProfileFacade.value,
  fillingProfileFacadeProblem: local.fillingProfileFacadeProblem.value,
  idFacade: local.idFacade.value,
  reliefFacadeAcrossMode: local.reliefFacadeAcrossMode.value,
  reliefFacadeAlongMode: local.reliefFacadeAlongMode.value,
  reliefFacadeImage: local.reliefFacadeImage.value,
} : {
  coatingYardHex: local.coatingYardHex.value,
  coatingYardImage: local.coatingYardImage.value,
  colorYardHex: local.colorYardHex.value,
  colorYardImage: local.colorYardImage.value,
  fillingProfileYard: local.fillingProfileYard.value,
  fillingProfileYardProblem: local.fillingProfileYardProblem.value,
  idYard: local.idYard.value,
  reliefYardAcrossMode: local.reliefYardAcrossMode.value,
  reliefYardAlongMode: local.reliefYardAlongMode.value,
  reliefYardImage: local.reliefYardImage.value,
})

const selectionEditedLocally = ref(false)
const draft = useWicketStepDraft(calc.getCurrentProductRowContext(), `profnastil-${props.side}`, {
  coatingFacadeHex: local.coatingFacadeHex,
  coatingFacadeImage: local.coatingFacadeImage,
  coatingYardHex: local.coatingYardHex,
  coatingYardImage: local.coatingYardImage,
  colorFacade: local.colorFacade,
  colorFacadeHex: local.colorFacadeHex,
  colorFacadeId: local.colorFacadeId,
  colorFacadeImage: local.colorFacadeImage,
  colorYardHex: local.colorYardHex,
  colorYardId: local.colorYardId,
  colorYardImage: local.colorYardImage,
  idFacade: local.idFacade,
  idYard: local.idYard,
  manufacturerFacadeId: local.manufacturerFacadeId,
  manufacturerYardId: local.manufacturerYardId,
  materialSupplierFacade: local.materialSupplierFacade,
  materialSupplierYard: local.materialSupplierYard,
  profileTypeFacadeId: local.profileTypeFacadeId,
  profileTypeYardId: local.profileTypeYardId,
  reliefFacadeAcrossMode: local.reliefFacadeAcrossMode,
  reliefFacadeAlongMode: local.reliefFacadeAlongMode,
  reliefFacadeImage: local.reliefFacadeImage,
  reliefYardAcrossMode: local.reliefYardAcrossMode,
  reliefYardAlongMode: local.reliefYardAlongMode,
  reliefYardImage: local.reliefYardImage,
  typeOfCoatingFacade: local.typeOfCoatingFacade,
  typeOfCoatingFacadeId: local.typeOfCoatingFacadeId,
  typeOfCoatingYard: local.typeOfCoatingYard,
  typeOfCoatingYardId: local.typeOfCoatingYardId,
  selectionEditedLocally,
})
const saveError = ref('')
const saving = ref(false)
const profile = computed({
  get: () => isFacade.value ? local.profileTypeFacadeId.value : local.profileTypeYardId.value,
  set: value => {
    if (isFacade.value) local.profileTypeFacadeId.value = value
    else local.profileTypeYardId.value = value
  },
})
const coating = computed({
  get: () => isFacade.value ? local.typeOfCoatingFacadeId.value : local.typeOfCoatingYardId.value,
  set: value => {
    if (isFacade.value) local.typeOfCoatingFacadeId.value = value
    else local.typeOfCoatingYardId.value = value
  },
})
const manufacturerId = computed({
  get: () => isFacade.value ? local.manufacturerFacadeId.value : local.manufacturerYardId.value,
  set: value => {
    if (isFacade.value) local.manufacturerFacadeId.value = value
    else local.manufacturerYardId.value = value
  },
})
const colorId = computed({
  get: () => isFacade.value ? local.colorFacadeId.value : local.colorYardId.value,
  set: value => {
    if (isFacade.value) local.colorFacadeId.value = value
    else local.colorYardId.value = value
  },
})
const colorName = computed({
  get: () => String((isFacade.value ? local.colorFacade.value : local.colorYard.value) ?? ''),
  set: value => {
    if (isFacade.value) local.colorFacade.value = value
    else local.colorYard.value = value
  },
})
const selectedMaterialId = computed<number | undefined>(() => {
  const value = Number(isFacade.value ? local.idFacade.value : local.idYard.value)
  return Number.isSafeInteger(value) && value > 0 ? value : undefined
})
const fieldBindings = computed(() => ({
  showMaterialSelectors: !props.tableMode,
  profile: profile.value,
  profileSelectItems: profileSelectItems.value,
  selectedMaterialId: selectedMaterialId.value,
  coating: coating.value,
  coatingSelectItems: coatingSelectItems.value,
  colorMode: colorMode.value,
  dictionaryColorId: dictionaryColorId.value,
  colorSelectItems: colorSelectItems.value,
  comboboxValue: comboboxValue.value,
  printechSelectItems: printechSelectItems.value,
  loading: loading.value || paletteLoading.value,
  loadError: loadError.value,
  submitted: submitted.value,
  colorValid: colorValid.value,
  onProfileChange: onProfileSelectChange,
  onCoatingChange: onCoatingSelectChange,
  onDictionaryColorChange,
  onPrintechColorChange,
  onCustomColorCreate,
}))
const selectedMaterial = computed(() => options.value.coatings.find(item => String(item.profnastilId) === String(selectedMaterialId.value)))
async function loadPalette(): Promise<void> {
  const revision = ++paletteRevision
  const context = contextKey.value
  const materialId = selectedMaterialId.value
  const current = () => !disposed && revision === paletteRevision && context === contextKey.value && materialId === selectedMaterialId.value
  paletteLoading.value = true
  options.value.colors = []
  try {
    const result = await getProfnastilColors(calc.modelId.value, materialId)
    if (!current()) return
    options.value.colors = result.colors
    if (props.tableMode && materialId !== undefined && selectionEditedLocally.value) await onColorChange()
  } catch {
    if (current()) loadError.value = 'Не удалось загрузить палитру материала.'
  } finally {
    if (current()) paletteLoading.value = false
  }
}
watch([contextKey, selectedMaterialId], () => { void loadPalette() }, { immediate: true })
const selectionDiagnostic = computed(() => selectionEditedLocally.value ? undefined : calc.materialSelectionProblems.value
  .filter(problem => problem.side === props.side).map(problem => problem.message).join(' ')
  || (selectedMaterialId.value && profile.value == null ? 'Не удалось восстановить связи материала. Выберите профиль и покрытие заново.' : '')
  || (loaded.value && !loading.value && !loadError.value && selectedMaterialId.value && !selectedMaterial.value
    ? 'Сохранённый материал недоступен. Выберите профиль и покрытие заново.' : ''))
const colorSettings = computed(() => {
  if (!selectedMaterial.value) return { mode: null, error: '' }
  if (materialPaletteSelection.value) return { mode: 'list' as const, error: '' }
  try {
    return { mode: getProfnastilColorMode(selectedMaterial.value.colorInputMode), error: '' }
  } catch (error) {
    return { mode: null, error: error instanceof Error ? error.message : 'Некорректный режим цвета покрытия.' }
  }
})
const colorMode = computed(() => colorSettings.value.mode)
const profileSelectItems = computed(() =>
  options.value.profiles.map(item => ({ id: item.id, label: item.name })),
)
const coatingSelectItems = computed(() =>
  options.value.coatings.map(item => ({ id: item.profnastilId, label: `${item.name} — ${formatMaterialThickness(item.thickness)} мм` })),
)
const colorSelectItems = computed(() => {
  const items = options.value.colors.map(item => ({ id: item.id, label: item.label ?? item.name, hex: item.hex }))
  if (dictionaryColorId.value && !allowedColor.value) {
    return [...items, { id: dictionaryColorId.value, label: `${colorName.value || `Цвет #${dictionaryColorId.value}`} (недоступен)`, disabled: true }]
  }
  return items
})
const printechSelectItems = computed(() =>
  getPrintechSelectItems(
    colorSelectItems.value,
    colorId.value == null || colorId.value === '' ? colorName.value : '',
  ),
)
const comboboxValue = computed(() => dictionaryColorId.value
  ?? (colorName.value.trim() ? `custom:${colorName.value.trim()}` : undefined))
const dictionaryColorId = computed<number | undefined>(() => {
  const value = Number(colorId.value)
  return Number.isSafeInteger(value) && value > 0 ? value : undefined
})
const hasColorId = computed(() => colorId.value != null && colorId.value !== '')
const allowedColor = computed(() => options.value.colors.some(item => String(item.id) === String(colorId.value)))
const colorDiagnostic = computed(() => {
  if (paletteLoading.value) return ''
  if (colorMode.value === 'list' && options.value.colors.length === 0) {
    return 'У покрытия нет доступных цветов. Проверьте настройки справочника.'
  }
  if (colorMode.value === 'none' && (hasColorId.value || colorName.value.trim())) {
    return 'Для этого покрытия цвет не выбирается. Выберите покрытие заново, чтобы очистить старый цвет.'
  }
  if (colorMode.value && hasColorId.value && !allowedColor.value) {
    return 'Сохранённый цвет недоступен для этого покрытия. Выберите цвет заново.'
  }
  return ''
})
const diagnostic = computed(() => tableError.value || loadError.value || colorSettings.value.error || selectionDiagnostic.value || colorDiagnostic.value)
const colorValid = computed(() => colorMode.value === 'none'
  ? !hasColorId.value && colorName.value.trim() === ''
  : hasColorId.value ? allowedColor.value : colorMode.value === 'combobox' && colorName.value.trim() !== '')
const valid = computed(() =>
  loaded.value && !loading.value && !paletteLoading.value && !diagnostic.value
  && profile.value !== null
  && selectedMaterial.value !== undefined
  && colorMode.value !== null && colorValid.value,
)

async function load(profileValue: number | null, coatingValue: number | null) {
  const revision = ++requestRevision
  const context = contextKey.value
  const current = () => !disposed && revision === requestRevision && context === contextKey.value
  loading.value = true
  loadError.value = ''
  try {
    const result = await getType2ProfnastilFormOptions(profileValue ?? undefined, coatingValue ?? undefined)
    if (!current()) return false
    options.value = { ...result, colors: options.value.colors }
    loaded.value = true
    return true
  } catch (error) {
    if (!current()) return false
    loadError.value = 'Не удалось загрузить справочник покрытий.'
    return false
  } finally {
    if (current()) loading.value = false
  }
}

watch(contextKey, () => {
  materialPaletteSelection.value = false
  requestRevision++
  options.value = { profiles: [], coatings: [], manufacturers: [], colors: [] }
  tableRows.value = []
  loaded.value = false
  void load(profile.value, coating.value)
  void loadTable()
})

async function loadTable(): Promise<void> {
  if (!props.tableMode) return
  const revision = ++tableRevision
  const context = contextKey.value
  const current = () => !disposed && revision === tableRevision && context === contextKey.value
  tableLoading.value = true
  tableError.value = ''
  try {
    const modelId = calc.modelId.value
    const requestFilters = { ...tableFilters.value }
    const result = await loadMaterialTable(page => getProfnastilTable(modelId, requestFilters, page), current)
    if (!current()) return
    tableRows.value = result.table
    tablePagination.value = result.pagination
  } catch {
    if (current()) tableError.value = 'Не удалось загрузить материалы заполнения. Повторите загрузку.'
  } finally {
    if (current()) tableLoading.value = false
  }
}
watch(tableFilters, () => { void loadTable() }, { deep: true })
const tableSelection = computed<ProfnastilRow | null>(() => {
  if (!selectedMaterialId.value) return null
  return tableRows.value.find(row => String(row.id) === String(selectedMaterialId.value)) ?? {
    id: selectedMaterialId.value,
    drawingProfile: isFacade.value ? local.fillingProfileFacade.value : local.fillingProfileYard.value,
    drawingProfileProblem: isFacade.value ? local.fillingProfileFacadeProblem.value : local.fillingProfileYardProblem.value,
    name: isFacade.value ? local.materialFacade.value : local.materialYard.value,
    material: isFacade.value ? local.materialFacade.value : local.materialYard.value,
    thickness: isFacade.value ? local.thicknessFacade.value : local.thicknessYard.value,
    typeOfCoating: isFacade.value ? local.typeOfCoatingFacade.value : local.typeOfCoatingYard.value,
  }
})
function resetTableSelection(): void {
  selectionEdited.value = true
  setDrawingProfile(null)
  if (!hasColorId.value) clearColor()
  applyManufacturer(null, null)
  if (isFacade.value) local.idFacade.value = ''
  else local.idYard.value = ''
  selectionEditedLocally.value = true
}
async function selectTableRow(row: ProfnastilRow): Promise<void> {
  const profileId = Number(row.profileTypeId)
  const coatingId = Number(row.typeOfCoatingId)
  if (!Number.isSafeInteger(profileId) || profileId < 1 || !Number.isSafeInteger(coatingId) || coatingId < 1) {
    tableError.value = 'У материала не заданы связи профиля и покрытия. Проверьте справочник.'
    return
  }
  if (String(row.id) === String(selectedMaterialId.value)) return
  resetTableSelection()
  profile.value = profileId
  coating.value = coatingId
  if (!await load(profileId, coatingId)) return
  const material = options.value.coatings.find(item => String(item.profnastilId) === String(row.id))
  if (!material) {
    tableError.value = 'Выбранный материал недоступен. Повторите загрузку.'
    return
  }
  tableError.value = ''
  selectionEditedLocally.value = true
  applyMaterial(material)
  applyManufacturer(row.manufacturerId, row.manufacturerName)
}

function setDrawingProfile(material: ProfnastilCoatingOption | null) {
  const descriptor = material === null ? { profile: null, problem: null }
    : parseFillingDrawingDescriptor(material.drawingProfile, material.drawingProfileProblem)
  if (isFacade.value) {
    local.fillingProfileFacade.value = descriptor.profile
    local.fillingProfileFacadeProblem.value = descriptor.problem
  } else {
    local.fillingProfileYard.value = descriptor.profile
    local.fillingProfileYardProblem.value = descriptor.problem
  }
}

function clearColor() {
  colorId.value = null
  colorName.value = ''
  if (isFacade.value) {
    local.colorFacadeHex.value = ''
    local.colorFacadeImage.value = ''
  } else {
    local.colorYardHex.value = ''
    local.colorYardImage.value = ''
  }
}

async function onProfileChange() {
  setDrawingProfile(null)
  coating.value = null
  applyManufacturer(null, null)
  clearColor()
  if (isFacade.value) local.idFacade.value = ''
  else local.idYard.value = ''
  await load(profile.value, null)
}

async function onProfileSelectChange(value: string | number | undefined) {
  selectionEditedLocally.value = true
  const id = Number(value)
  profile.value = options.value.profiles.some(item => Number(item.id) === id) ? id : null
  const label = options.value.profiles.find(item => Number(item.id) === profile.value)?.name ?? ''
  if (isFacade.value) {
    local.materialFacade.value = label
    local.typeOfCoatingFacade.value = ''
  } else {
    local.materialYard.value = label
    local.typeOfCoatingYard.value = ''
  }
  await onProfileChange()
}

async function onCoatingSelectChange(value: string | number | undefined) {
  const material = options.value.coatings.find(item => String(item.profnastilId) === String(value))
  if (!material) return
  selectionEdited.value = true
  coating.value = material.id
  applyMaterial(material)
  clearColor()
  if (await load(profile.value, coating.value)) await onCoatingChange()
}

function applyManufacturer(id: number | null | undefined, name: string | null | undefined): void {
  manufacturerId.value = id ?? null
  if (isFacade.value) local.materialSupplierFacade.value = name ?? ''
  else local.materialSupplierYard.value = name ?? ''
}

function applyMaterial(selected: ProfnastilCoatingOption) {
  if (String(selected.profnastilId) !== String(selectedMaterialId.value)) {
    applyManufacturer(selected.manufacturerId, selected.manufacturerName)
  }
  materialPaletteSelection.value = true
  setDrawingProfile(selected)
  const profileName = options.value.profiles.find(item => Number(item.id) === profile.value)?.name ?? ''
  if (isFacade.value) {
    local.materialFacade.value = profileName
    local.typeOfCoatingFacade.value = selected.name
    local.idFacade.value = selected.profnastilId
    local.thicknessFacade.value = String(selected.thickness)
    local.coatingFacadeHex.value = selected.coatingHex ?? ''
    local.coatingFacadeImage.value = selected.coatingImage ?? ''
    local.reliefFacadeImage.value = selected.reliefImage ?? ''
    local.reliefFacadeAlongMode.value = selected.reliefAlongMode ?? 'stretch'
    local.reliefFacadeAcrossMode.value = selected.reliefAcrossMode ?? 'repeat'
  } else {
    local.materialYard.value = profileName
    local.typeOfCoatingYard.value = selected.name
    local.idYard.value = selected.profnastilId
    local.thicknessYard.value = String(selected.thickness)
    local.coatingYardHex.value = selected.coatingHex ?? ''
    local.coatingYardImage.value = selected.coatingImage ?? ''
    local.reliefYardImage.value = selected.reliefImage ?? ''
    local.reliefYardAlongMode.value = selected.reliefAlongMode ?? 'stretch'
    local.reliefYardAcrossMode.value = selected.reliefAcrossMode ?? 'repeat'
  }
}

async function onCoatingChange() {
  clearColor()
  const selected = selectedMaterial.value
  if (selected) applyMaterial(selected)
}

async function onColorChange() {
  selectionEdited.value = true
  const selected = options.value.colors.find(item =>
    String(item.id) === String(colorId.value),
  )
  if (selected) {
    colorId.value = selected.id
    colorName.value = selected.name
    if (isFacade.value) {
      local.colorFacadeHex.value = selected.hex ?? ''
      local.colorFacadeImage.value = selected.image ?? ''
    } else {
      local.colorYardHex.value = selected.hex ?? ''
      local.colorYardImage.value = selected.image ?? ''
    }
  } else {
    clearColor()
  }
}

async function onPrintechColorChange(value: number | string | null) {
  const selected = options.value.colors.find(item => typeof value === 'number' && item.id === value)
  if (selected) {
    colorId.value = selected.id
    await onColorChange()
  } else if (value === `custom:${colorName.value.trim()}`) {
    await onCustomColorCreate(colorName.value)
  }
}

async function onCustomColorCreate(_value: string): Promise<void> {
  // Historical custom captions remain readable; new choices require a material color ID.
}

async function onDictionaryColorChange(value: number | undefined) {
  colorId.value = value ?? null
  await onColorChange()
}

async function save() {
  if (loading.value || loadError.value || colorSettings.value.error) return
  if (selectionEdited.value && selectedMaterialId.value && !valid.value) return
  const suffix = isFacade.value ? 'Facade' : 'Yard'
  const context = contextKey.value
  await saveWicketData({
    ...calc.getBaseSavePayload(),
    [`id${suffix}`]: isFacade.value ? local.idFacade.value || null : local.idYard.value || null,
    [`material${suffix}`]: isFacade.value ? local.materialFacade.value : local.materialYard.value,
    [`manufacturer${suffix}Id`]: manufacturerId.value || null,
    [`typeOfCoating${suffix}`]: isFacade.value ? local.typeOfCoatingFacade.value : local.typeOfCoatingYard.value,
    [`color${suffix}Id`]: colorId.value || null,
    [`color${suffix}`]: colorName.value.trim(),
    [`thickness${suffix}`]: isFacade.value ? local.thicknessFacade.value : local.thicknessYard.value,
  })
  if (disposed || context !== contextKey.value) return
  if (isFacade.value) calc.coatingFacadeHex.value = local.coatingFacadeHex.value
  if (isFacade.value) calc.coatingFacadeImage.value = local.coatingFacadeImage.value
  if (!isFacade.value) calc.coatingYardHex.value = local.coatingYardHex.value
  if (!isFacade.value) calc.coatingYardImage.value = local.coatingYardImage.value
  if (isFacade.value) calc.colorFacade.value = local.colorFacade.value
  if (isFacade.value) calc.colorFacadeHex.value = local.colorFacadeHex.value
  if (isFacade.value) calc.colorFacadeId.value = local.colorFacadeId.value
  if (isFacade.value) calc.colorFacadeImage.value = local.colorFacadeImage.value
  if (!isFacade.value) calc.colorYard.value = local.colorYard.value
  if (!isFacade.value) calc.colorYardHex.value = local.colorYardHex.value
  if (!isFacade.value) calc.colorYardId.value = local.colorYardId.value
  if (!isFacade.value) calc.colorYardImage.value = local.colorYardImage.value
  if (isFacade.value) calc.fillingProfileFacade.value = local.fillingProfileFacade.value
  if (isFacade.value) calc.fillingProfileFacadeProblem.value = local.fillingProfileFacadeProblem.value
  if (!isFacade.value) calc.fillingProfileYard.value = local.fillingProfileYard.value
  if (!isFacade.value) calc.fillingProfileYardProblem.value = local.fillingProfileYardProblem.value
  if (isFacade.value) calc.idFacade.value = local.idFacade.value
  if (!isFacade.value) calc.idYard.value = local.idYard.value
  if (isFacade.value) calc.manufacturerFacadeId.value = local.manufacturerFacadeId.value
  if (!isFacade.value) calc.manufacturerYardId.value = local.manufacturerYardId.value
  if (isFacade.value) calc.materialFacade.value = local.materialFacade.value
  if (isFacade.value) calc.materialSupplierFacade.value = local.materialSupplierFacade.value
  if (!isFacade.value) calc.materialSupplierYard.value = local.materialSupplierYard.value
  if (!isFacade.value) calc.materialYard.value = local.materialYard.value
  if (isFacade.value) calc.profileTypeFacadeId.value = local.profileTypeFacadeId.value
  if (!isFacade.value) calc.profileTypeYardId.value = local.profileTypeYardId.value
  if (isFacade.value) calc.reliefFacadeAcrossMode.value = local.reliefFacadeAcrossMode.value
  if (isFacade.value) calc.reliefFacadeAlongMode.value = local.reliefFacadeAlongMode.value
  if (isFacade.value) calc.reliefFacadeImage.value = local.reliefFacadeImage.value
  if (!isFacade.value) calc.reliefYardAcrossMode.value = local.reliefYardAcrossMode.value
  if (!isFacade.value) calc.reliefYardAlongMode.value = local.reliefYardAlongMode.value
  if (!isFacade.value) calc.reliefYardImage.value = local.reliefYardImage.value
  if (isFacade.value) calc.thicknessFacade.value = local.thicknessFacade.value
  if (!isFacade.value) calc.thicknessYard.value = local.thicknessYard.value
  if (isFacade.value) calc.typeOfCoatingFacade.value = local.typeOfCoatingFacade.value
  if (isFacade.value) calc.typeOfCoatingFacadeId.value = local.typeOfCoatingFacadeId.value
  if (!isFacade.value) calc.typeOfCoatingYard.value = local.typeOfCoatingYard.value
  if (!isFacade.value) calc.typeOfCoatingYardId.value = local.typeOfCoatingYardId.value
  calc.materialSelectionProblems.value = calc.materialSelectionProblems.value.filter(problem => problem.side !== props.side)
  selectionEdited.value = false
}

async function validate(): Promise<boolean> {
  submitted.value = true
  if (!valid.value || saving.value) return false
  saving.value = true
  saveError.value = ''
  const values = draft.snapshot()
  try {
    await save()
    draft.confirmed(values)
    return true
  } catch {
    saveError.value = 'Не удалось сохранить заполнение. Повторите попытку.'
    return false
  } finally { saving.value = false }
}

defineExpose({ validate, valid, hasChanges: draft.hasChanges })

onMounted(async () => {
  draft.restore()
  if (draft.hasChanges()) materialPaletteSelection.value = true
  await Promise.all([load(profile.value, coating.value), loadTable()])
  if (draft.hasChanges() && selectedMaterial.value) setDrawingProfile(selectedMaterial.value)
})
</script>

<template>
  <div class="profnastil-form">
    <p v-if="saveError" role="alert" class="text-sm text-red-600">{{ saveError }}</p>
    <ProfnastilMaterialTable
      v-if="tableMode" class="col-span-full" :model-id="calc.modelId.value"
      :rows="tableRows" :selected-row="tableSelection" :loading="tableLoading || loading"
      v-model:filters="tableFilters" :pagination="tablePagination"
      @select="selectTableRow" @page="tablePagination.page = $event"
    >
      <template #appearance>
        <T2ProfnastilFields v-bind="fieldBindings" />
      </template>
    </ProfnastilMaterialTable>
    <button v-if="tableMode && tableError" type="button" class="col-span-full" @click="loadTable()">Повторить загрузку</button>
    <p v-if="submitted && tableMode && !selectedMaterialId" role="alert" class="col-span-full text-red-600">Выберите материал заполнения</p>
    <p v-if="diagnostic" role="alert" class="col-span-full text-red-600">{{ diagnostic }}</p>
    <T2ProfnastilFields v-if="!tableMode" class="col-span-full" v-bind="fieldBindings" />
  </div>
</template>

<style scoped>
.profnastil-form {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
  width: 100%;
  padding: 8px 4px;
}
@media (min-width: 768px) {
  .profnastil-form {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.form-field {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 6px;
}
</style>
