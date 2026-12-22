import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { defineComponent, h } from 'vue'
import { beforeEach, expect, it, vi } from 'vitest'
import { getType2ProfnastilFormOptions, getProfnastilColors, saveWicketData } from '../../../app/api/wicket'
import type { ProfnastilFormOptions } from '../../../app/api/wicket'
import { useCalculation } from '../../../composables/useCalculation'
import T2ProfnastilForm from './T2ProfnastilForm.vue'

vi.mock('../../../app/api/wicket', async original => ({
  ...(await original<typeof import('../../../app/api/wicket')>()),
  getType2ProfnastilFormOptions: vi.fn(),
  getProfnastilColors: vi.fn(),
  saveWicketData: vi.fn().mockResolvedValue({ lockVersion: 1 }),
}))

const Select = defineComponent({
  name: 'B24SelectMenu',
  props: ['modelValue', 'items', 'disabled'],
  emits: ['update:modelValue'],
  setup: () => () => h('div'),
})
const Input = defineComponent({
  name: 'B24InputMenu',
  props: ['modelValue', 'items', 'disabled', 'valueKey', 'createItem'],
  emits: ['update:modelValue', 'create'],
  setup: () => () => h('div'),
})
let response: ProfnastilFormOptions

beforeEach(() => {
  sessionStorage.clear()
  setActivePinia(createPinia())
  vi.clearAllMocks()
  const calc = useCalculation()
  calc.reset()
  calc.orderId.value = 42
  calc.number.value = 42
  calc.productRowId.value = 7
  calc.modelId.value = '2'
  calc.loadFromApi({
    modelId: '2', idFacade: 22, materialFacadeGlob: 'Профлист',
    materialFacade: 'Старая подпись профиля', typeOfCoatingFacade: 'Старая подпись покрытия',
    profileTypeFacadeId: 901, typeOfCoatingFacadeId: 707,
    colorFacadeId: 603, colorFacade: 'Цвет',
  })
  response = {
    profiles: [{ id: 901, name: 'Профиль' }, { id: 902, name: 'Профиль' }],
    coatings: [
      { id: 707, drawingProfile: { kind: 'mp10' }, drawingProfileProblem: null, name: 'Любое покрытие', profnastilId: 21, manufacturerId: 71, manufacturerName: 'Любое имя', thickness: '0.45', colorInputMode: 'list', isDoubleSided: true, coatingHex: null, coatingImage: null, reliefImage: null },
      { id: 707, drawingProfile: { kind: 'c20' }, drawingProfileProblem: null, name: 'Любое покрытие', profnastilId: 22, thickness: '0.50', colorInputMode: 'list', isDoubleSided: true, coatingHex: null, coatingImage: null, reliefImage: null },
    ],
    manufacturers: [],
    colors: [{ id: 604, name: 'Цвет', hex: '#000000', image: null }, { id: 603, name: 'Цвет', label: 'Цвет - Белый', hex: '#ffffff', image: null }],
  }
  vi.mocked(getType2ProfnastilFormOptions).mockResolvedValue(response)
  vi.mocked(getProfnastilColors).mockImplementation(async () => ({ colors: response.colors }))
})

function render(side: 'facade' | 'yard' = 'facade') {
  return mount(T2ProfnastilForm, { props: { side }, global: { stubs: { B24SelectMenu: Select, SelectMenu: Select, B24InputMenu: Input, InputMenu: Input } } })
}

it.each(['context', 'unmount'] as const)('updates profile before awaiting options and ignores stale continuation after %s', async mode => {
  const wrapper = render()
  await flushPromises()
  let resolve!: (value: ProfnastilFormOptions) => void
  vi.mocked(getType2ProfnastilFormOptions).mockReturnValueOnce(new Promise(done => { resolve = done }))
  wrapper.findAllComponents(Select)[1]?.vm.$emit('update:modelValue', 21)
  await flushPromises()
  const calc = useCalculation()
  expect(wrapper.findAllComponents(Select)[1]?.props('modelValue')).toBe(21)
  expect(calc.fillingProfileFacade.value).toBeNull()
  if (mode === 'context') calc.productRowId.value = 99
  else wrapper.unmount()
  calc.idFacade.value = 999
  calc.fillingProfileFacade.value = { kind: 'mp20' }
  calc.colorFacade.value = 'Новый цвет'
  resolve(response)
  await flushPromises()
  expect(calc.idFacade.value).toBe(999)
  expect(calc.fillingProfileFacade.value).toEqual({ kind: 'mp20' })
  expect(calc.colorFacade.value).toBe('Новый цвет')
  expect(saveWicketData).not.toHaveBeenCalled()
})

it('restores profile and thickness variant by IDs despite stale or duplicate names', async () => {
  const wrapper = render()
  await flushPromises()
  expect(getType2ProfnastilFormOptions).toHaveBeenCalledWith(901, 707)
  const selects = wrapper.findAllComponents(Select)
  expect(selects[0]?.props('modelValue')).toBe(901)
  expect(selects[1]?.props('modelValue')).toBe(22)
  expect(selects[1]?.props('items')).toEqual([
    { id: 21, label: 'Любое покрытие — 0,45 мм' }, { id: 22, label: 'Любое покрытие — 0,50 мм' },
  ])
})

it.each(['facade', 'yard'] as const)('keeps %s profile selection and reset independent of the opposite side', async side => {
  const calc = useCalculation()
  calc.profileTypeYardId.value = 901
  calc.typeOfCoatingYardId.value = 707
  calc.materialYardGlob.value = 'Профлист'
  const target = side === 'facade' ? calc.fillingProfileFacade : calc.fillingProfileYard
  const opposite = side === 'facade' ? calc.fillingProfileYard : calc.fillingProfileFacade
  opposite.value = { kind: 'mp20' }
  const wrapper = render(side)
  await flushPromises()
  wrapper.findAllComponents(Select)[1]?.vm.$emit('update:modelValue', 21)
  await flushPromises()
  expect(wrapper.findAllComponents(Select)[1]?.props('modelValue')).toBe(21)
  expect(target.value).toBeNull()
  expect(opposite.value).toEqual({ kind: 'mp20' })
  wrapper.findAllComponents(Select)[0]?.vm.$emit('update:modelValue', 902)
  await flushPromises()
  expect(target.value).toBeNull()
  expect(opposite.value).toEqual({ kind: 'mp20' })
  wrapper.unmount()
})

it('can select yard metadata while a facade catalog request is still pending', async () => {
  const calc = useCalculation()
  calc.profileTypeYardId.value = 901
  calc.typeOfCoatingYardId.value = 707
  calc.materialYardGlob.value = 'Профлист'
  const facade = render()
  await flushPromises()
  let resolve!: (value: ProfnastilFormOptions) => void
  vi.mocked(getType2ProfnastilFormOptions).mockReturnValueOnce(new Promise(done => { resolve = done }))
  facade.findAllComponents(Select)[1]?.vm.$emit('update:modelValue', 22)
  await flushPromises()
  const yard = render('yard')
  await flushPromises()
  yard.findAllComponents(Select)[1]?.vm.$emit('update:modelValue', 21)
  await flushPromises()
  expect(yard.findAllComponents(Select)[1]?.props('modelValue')).toBe(21)
  expect(calc.fillingProfileYard.value).toBeNull()
  expect(calc.fillingProfileFacade.value).toBeNull()
  resolve(response)
  await flushPromises()
  expect(yard.findAllComponents(Select)[1]?.props('modelValue')).toBe(21)
  expect(calc.fillingProfileYard.value).toBeNull()
  expect(calc.fillingProfileFacade.value).toBeNull()
  facade.unmount()
  yard.unmount()
})

it('selects a material variant without confusing the shared coating ID', async () => {
  const wrapper = render()
  await flushPromises()
  wrapper.findAllComponents(Select)[1]?.vm.$emit('update:modelValue', 21)
  await flushPromises()
  const calc = useCalculation()
  expect(calc.idFacade.value).toBe(22)
  expect(saveWicketData).not.toHaveBeenCalled()
  expect(wrapper.findAllComponents(Select)[2]?.props('items')).toContainEqual({ id: 603, label: 'Цвет - Белый', hex: '#ffffff' })
  wrapper.findAllComponents(Select)[2]?.vm.$emit('update:modelValue', 603)
  await flushPromises()
  expect(saveWicketData).not.toHaveBeenCalled()
  expect(await validate(wrapper)).toBe(true)
  expect(calc.idFacade.value).toBe(21)
  expect(calc.fillingProfileFacade.value).toEqual({ kind: 'mp10' })
  expect(calc.fillingProfileFacadeProblem.value).toBeNull()
  expect(calc.thicknessFacade.value).toBe('0.45')
  expect(calc.typeOfCoatingFacade.value).toBe('Любое покрытие')
  expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ idFacade: 21, materialFacade: 'Профиль', typeOfCoatingFacade: 'Любое покрытие', colorFacadeId: 603 }))
})

it('keeps a chosen dictionary color ID when another color has the same name', async () => {
  const wrapper = render()
  await flushPromises()
  wrapper.findAllComponents(Select)[2]?.vm.$emit('update:modelValue', 603)
  await flushPromises()
  expect(saveWicketData).not.toHaveBeenCalled()
  expect(await validate(wrapper)).toBe(true)
  expect(useCalculation().colorFacade.value).toBe('Цвет')
  expect(useCalculation().colorFacadeId.value).toBe(603)
  expect(useCalculation().colorFacadeHex.value).toBe('#ffffff')
})

it('shows a legacy-selection diagnostic instead of silently choosing a material', async () => {
  useCalculation().loadFromApi({ materialSelectionProblems: [{ side: 'facade', reason: 'ambiguous', message: 'Найдено несколько материалов. Выберите заново.' }] })
  const wrapper = render()
  await flushPromises()
  expect(wrapper.text()).toContain('Найдено несколько материалов. Выберите заново.')
  expect(await (wrapper.vm as unknown as { validate: () => Promise<boolean> }).validate()).toBe(false)
  expect(saveWicketData).not.toHaveBeenCalled()
})

async function validate(wrapper: ReturnType<typeof render>) {
  return (wrapper.vm as unknown as { validate: () => Promise<boolean> }).validate()
}

it('hides color for none and saves without a required color', async () => {
  response.coatings.forEach(item => { item.colorInputMode = 'none' })
  useCalculation().colorFacadeId.value = null
  useCalculation().colorFacade.value = ''
  const wrapper = render()
  await flushPromises()
  expect(wrapper.findAllComponents(Select)).toHaveLength(2)
  expect(wrapper.findComponent(Input).exists()).toBe(false)
  expect(await validate(wrapper)).toBe(true)
  expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ colorFacadeId: null, colorFacade: '' }))
})

it.each([603, 999])('does not clear or save historical none color ID %s on hydration', async id => {
  response.coatings.forEach(item => { item.colorInputMode = 'none' })
  useCalculation().colorFacadeId.value = id
  const wrapper = render()
  await flushPromises()
  expect(useCalculation().colorFacadeId.value).toBe(id)
  expect(useCalculation().colorFacade.value).toBe('Цвет')
  expect(saveWicketData).not.toHaveBeenCalled()
  expect(await validate(wrapper)).toBe(false)
  expect(wrapper.get('[role="alert"]').text()).toContain('очистить старый цвет')
  wrapper.findAllComponents(Select)[1]?.vm.$emit('update:modelValue', 21)
  await flushPromises()
  expect(saveWicketData).not.toHaveBeenCalled()
  expect(await validate(wrapper)).toBe(false)
})

it.each([undefined, 'broken', 'Глянец'])(
  'shows a contract diagnostic for mode %s without throwing or submitting', async mode => {
    response.coatings.forEach(item => Object.assign(item, { colorInputMode: mode }))
    const wrapper = render()
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('режим цвета')
    expect(await validate(wrapper)).toBe(false)
    expect(saveWicketData).not.toHaveBeenCalled()
    expect(useCalculation().colorFacadeId.value).toBe(603)
  },
)

it('reports an empty list without switching to free text', async () => {
  response.colors = []
  const wrapper = render()
  await flushPromises()
  expect(wrapper.get('[role="alert"]').text()).toContain('нет доступных цветов')
  expect(wrapper.findComponent(Input).exists()).toBe(false)
  expect(await validate(wrapper)).toBe(false)
  expect(saveWicketData).not.toHaveBeenCalled()
})

it.each(['list', 'combobox'] as const)('keeps an unavailable saved ID visible in %s without replacing it by label', async mode => {
  response.coatings.forEach(item => { item.colorInputMode = mode })
  useCalculation().colorFacadeId.value = 999
  const wrapper = render()
  await flushPromises()
  expect(wrapper.get('[role="alert"]').text()).toContain('недоступен')
  expect(await validate(wrapper)).toBe(false)
  expect(useCalculation().colorFacadeId.value).toBe(999)
  const items = mode === 'list'
    ? wrapper.findAllComponents(Select)[2]!.props('items')
    : wrapper.findComponent(Input).props('items')
  expect(items).toContainEqual({ id: 999, label: 'Цвет (недоступен)', disabled: true })
  expect(saveWicketData).not.toHaveBeenCalled()
})

it('selects duplicate-label historical combobox options by ID and rejects new free text', async () => {
  response.coatings.forEach(item => { item.colorInputMode = 'combobox' })
  const wrapper = render()
  await flushPromises()
  const input = wrapper.findComponent(Input)
  expect(input.props('valueKey')).toBe('id')
  expect(input.props('createItem')).toBe(false)
  expect(input.props('modelValue')).toBe(603)
  input.vm.$emit('update:modelValue', 604)
  await flushPromises()
  expect(await validate(wrapper)).toBe(true)
  expect(useCalculation().colorFacadeId.value).toBe(604)
  expect(useCalculation().colorFacadeHex.value).toBe('#000000')
  vi.mocked(saveWicketData).mockClear()
  input.vm.$emit('create', 'Цвет')
  await flushPromises()
  expect(useCalculation().colorFacadeId.value).toBe(604)
  expect(useCalculation().colorFacadeHex.value).toBe('#000000')
  expect(saveWicketData).not.toHaveBeenCalled()

})

it('allows custom text with no dictionary options and does not write on load', async () => {
  response.coatings.forEach(item => { item.colorInputMode = 'combobox' })
  response.colors = []
  useCalculation().colorFacadeId.value = null
  useCalculation().colorFacade.value = 'Особая текстура'
  const wrapper = render()
  await flushPromises()
  expect(saveWicketData).not.toHaveBeenCalled()
  expect(wrapper.findComponent(Input).props('items')).toEqual([{ id: 'custom:Особая текстура', label: 'Особая текстура' }])
  expect(await validate(wrapper)).toBe(true)
  expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ colorFacadeId: null, colorFacade: 'Особая текстура' }))
})

it('shows a load error and blocks submission without changing historical state', async () => {
  vi.mocked(getType2ProfnastilFormOptions).mockRejectedValue(new Error('Справочник недоступен'))
  const wrapper = render()
  await flushPromises()
  expect(wrapper.get('[role="alert"]').text()).toContain('Не удалось загрузить справочник')
  expect(await validate(wrapper)).toBe(false)
  expect(saveWicketData).not.toHaveBeenCalled()
  expect(useCalculation().colorFacadeId.value).toBe(603)
})

it.each(['facade', 'yard'] as const)('inherits %s manufacturer only when material changes', async side => {
  const calc = useCalculation()
  calc.loadFromApi({ idYard: 22, profileTypeYardId: 901, typeOfCoatingYardId: 707, colorYardId: 603, materialYardGlob: 'Профлист' })
  calc.manufacturerFacadeId.value = 99
  calc.manufacturerYardId.value = 98
  const target = side === 'facade' ? calc.manufacturerFacadeId : calc.manufacturerYardId
  const opposite = side === 'facade' ? calc.manufacturerYardId : calc.manufacturerFacadeId
  const wrapper = render(side)
  await flushPromises()
  expect(wrapper.text()).not.toContain('Производитель')
  expect(target.value).toBe(side === 'facade' ? 99 : 98)
  expect(saveWicketData).not.toHaveBeenCalled()
  wrapper.findAllComponents(Select)[1]!.vm.$emit('update:modelValue', 21)
  await flushPromises()
  expect(target.value).toBe(side === 'facade' ? 99 : 98)
  expect(opposite.value).toBe(side === 'facade' ? 98 : 99)
  expect(saveWicketData).not.toHaveBeenCalled()
  wrapper.findAllComponents(Select)[2]!.vm.$emit('update:modelValue', 603)
  await flushPromises()
  expect(await validate(wrapper)).toBe(true)
  expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ [side === 'facade' ? 'manufacturerFacadeId' : 'manufacturerYardId']: 71 }))
  wrapper.unmount()
})

it('uses the same combobox contract on the yard without changing facade color', async () => {
  response.coatings.forEach(item => { item.colorInputMode = 'combobox' })
  useCalculation().loadFromApi({ idYard: 22, profileTypeYardId: 901, typeOfCoatingYardId: 707, colorYardId: 603, colorYard: 'Цвет', materialYardGlob: 'Профлист' })
  const wrapper = render('yard')
  await flushPromises()
  wrapper.findComponent(Input).vm.$emit('create', 'Особый цвет двора')
  await flushPromises()
  expect(saveWicketData).not.toHaveBeenCalled()
  expect(useCalculation().colorYardId.value).toBe(603)
  expect(useCalculation().colorFacadeId.value).toBe(603)
  expect(useCalculation().colorFacade.value).toBe('Цвет')
})

it('does not treat an unselected material as a broken mode or select a default', async () => {
  const calc = useCalculation()
  calc.idFacade.value = ''
  calc.profileTypeFacadeId.value = null
  calc.typeOfCoatingFacadeId.value = null
  calc.colorFacadeId.value = null
  calc.colorFacade.value = ''
  const wrapper = render()
  await flushPromises()
  expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  expect(wrapper.findAllComponents(Select)).toHaveLength(2)
  expect(await validate(wrapper)).toBe(false)
  expect(calc.idFacade.value).toBe('')
  expect(saveWicketData).not.toHaveBeenCalled()
})

it('does not save a changed material which disappears on options reload', async () => {
  const wrapper = render()
  await flushPromises()
  vi.mocked(getType2ProfnastilFormOptions).mockResolvedValueOnce({ ...response, coatings: [] })
  wrapper.findAllComponents(Select)[1]?.vm.$emit('update:modelValue', 21)
  await flushPromises()
  expect(wrapper.get('[role="alert"]').text()).toContain('материал недоступен')
  expect(saveWicketData).not.toHaveBeenCalled()
  expect(await validate(wrapper)).toBe(false)
})

it('loads the actual material palette independently of the coating palette', async () => {
  vi.mocked(getProfnastilColors).mockResolvedValue({ colors: [{ id: 909, name: 'Палитра материала', hex: null, image: null }] })
  const wrapper = render()
  await flushPromises()
  expect(getProfnastilColors).toHaveBeenLastCalledWith('2', 22)
  expect(wrapper.findAllComponents(Select)[2]?.props('items')).toContainEqual({ id: 909, label: 'Палитра материала', hex: null })
  expect(wrapper.findAllComponents(Select)[2]?.props('items')).not.toContainEqual(expect.objectContaining({ id: 604 }))
  expect(useCalculation().colorFacadeId.value).toBe(603)
  expect(saveWicketData).not.toHaveBeenCalled()
  wrapper.unmount()
})

it.each(['none', 'combobox'] as const)('requires the material palette for new %s coating selections', async mode => {
  response.coatings.forEach(item => { item.colorInputMode = mode })
  const wrapper = render()
  await flushPromises()
  wrapper.findAllComponents(Select)[1]?.vm.$emit('update:modelValue', 21)
  await flushPromises()
  expect(wrapper.findComponent(Input).exists()).toBe(false)
  expect(wrapper.findAllComponents(Select)).toHaveLength(3)
  expect(saveWicketData).not.toHaveBeenCalled()
  expect(await validate(wrapper)).toBe(false)
  wrapper.unmount()
})
