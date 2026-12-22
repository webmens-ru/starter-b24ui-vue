import { defineComponent } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useCalculation } from '../../../composables/useCalculation'
import ProfnastilFacade from './ProfnastilFacade.vue'
import form from './ProfnastilFacade.vue?raw'
import ColorSelectMenu from '../shared/ColorSelectMenu.vue'
import T9ProfnastilFacade from '../type9/T9ProfnastilFacade.vue'

const apiMocks = vi.hoisted(() => ({
  getProfnastilTable: vi.fn(),
  getProfnastilColors: vi.fn(),
  saveWicketData: vi.fn(),
  recalculate: vi.fn(),
}))

vi.mock('../../../app/api/wicket', async importOriginal => ({
  ...await importOriginal<typeof import('../../../app/api/wicket')>(),
  ...apiMocks,
}))

const registerPreview = vi.hoisted(() => vi.fn<(read: () => Record<string, unknown>) => void>())
vi.mock('../drawing/wicketDrawingPreview', () => ({ useWicketDrawingPreview: registerPreview }))

const SelectMenuStub = defineComponent({
  name: 'B24SelectMenu',
  props: ['modelValue', 'items', 'disabled', 'b24ui'],
  emits: ['update:modelValue'],
  template: `
    <select :value="modelValue ?? ''" :disabled="disabled" @change="$emit('update:modelValue', Number($event.target.value))">
      <option value="">Не выбран</option>
      <option v-for="item in items" :key="item.id" :value="item.id">{{ item.label }}</option>
    </select>
  `,
})

function mountFacade() {
  return mount(ProfnastilFacade, {
    global: {
      stubs: {
        B24Button: { props: ['label', 'disabled'], template: '<button :data-label="label" :disabled="disabled">{{ label }}</button>' },
        B24Modal: true,
        B24SelectMenu: SelectMenuStub,
        SelectMenu: SelectMenuStub,
        MaterialFilterMenu: true,
      },
    },
  })
}

describe('ProfnastilFacade color contract', () => {
  it('ignores a late material catalog response after the product row context changes', async () => {
    let resolve!: (value: unknown) => void
    apiMocks.getProfnastilTable.mockReturnValueOnce(new Promise(done => { resolve = done }))
    const wrapper = mountFacade()
    const calc = useCalculation()
    calc.productRowId.value = 99
    calc.fillingProfileFacade.value = { kind: 'mp20' }
    await flushPromises()
    resolve({ table: [{ id: 997, name: 'Просроченный каталог', material: 'Просроченный каталог', form: 'Форма', thickness: '0.45', typeOfCoating: 'Покрытие', drawingProfile: { kind: 'c8' }, drawingProfileProblem: null }],
      pagination: { page: 1, pageSize: 100, totalCount: 1, pageCount: 1 } })
    await flushPromises()
    expect(wrapper.text()).not.toContain('Просроченный каталог')
    expect(calc.fillingProfileFacade.value).toEqual({ kind: 'mp20' })
    wrapper.unmount()
  })

  it('inherits manufacturer by profile type ID and keeps it when choosing a color', async () => {
    apiMocks.getProfnastilTable.mockResolvedValue({
      table: [{ id: 7, manufacturerId: 4, manufacturerName: 'Производитель типа', drawingProfile: { kind: 'c8' }, drawingProfileProblem: null, name: 'Материал', material: 'Тип', thickness: '0.5', typeOfCoating: 'Покрытие' }],
      pagination: { page: 1, pageSize: 100, totalCount: 1, pageCount: 1 },
    })
    const wrapper = mountFacade()
    await flushPromises()
    await wrapper.get('tbody input[type="checkbox"]').setValue(true)
    await flushPromises()
    expect(apiMocks.saveWicketData).not.toHaveBeenCalled()
    await wrapper.get('select').setValue('8')
    await wrapper.findAll('button').find(button => button.text() === 'Далее')!.trigger('click')
    await flushPromises()
    expect(useCalculation().manufacturerFacadeId.value).toBe(4)
    expect(useCalculation().materialSupplierFacade.value).toBe('Производитель типа')
    expect(apiMocks.saveWicketData.mock.lastCall?.[0]).toMatchObject({ manufacturerFacadeId: 4, materialSupplierFacade: 'Производитель типа' })
    expect(useCalculation().data.value.find(block => block.blockCode === 'fillingFacade')?.params)
      .toContainEqual({ paramCode: 'materialManufacturer', name: 'Производитель материала', value: 'Производитель типа' })
    wrapper.unmount()
  })

  it('previews the selected profile and color before confirming', async () => {
    const wrapper = mountFacade()
    await flushPromises()
    const preview = registerPreview.mock.lastCall![0]
    await wrapper.get('tbody input[type="checkbox"]').setValue(true)
    await flushPromises()
    expect(preview()).toMatchObject({ idFacade: 7, fillingProfileFacade: { kind: 'c8' } })
    await wrapper.get('select').setValue('8')
    expect(preview()).toMatchObject({ colorFacadeHex: '#442F29', colorFacadeImage: '/colors/8017.webp' })
    expect(useCalculation().idFacade.value).toBe('')
    expect(apiMocks.saveWicketData).not.toHaveBeenCalled()
    expect(apiMocks.recalculate).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('loads colors for the selected material and rejects arbitrary IDs', async () => {
    const wrapper = mountFacade()
    await flushPromises()
    await wrapper.get('tbody input[type="checkbox"]').setValue(true)
    await flushPromises()
    expect(apiMocks.getProfnastilColors).toHaveBeenLastCalledWith('1', 7)
    const color = wrapper.findComponent(SelectMenuStub).element
    expect(color.closest('td')?.getAttribute('colspan')).toBe('5')
    expect(color.closest('tr')).toBe(wrapper.get('tbody tr.selected').element.nextElementSibling)
    apiMocks.saveWicketData.mockClear()
    wrapper.findComponent(SelectMenuStub).vm.$emit('update:modelValue', 999)
    await flushPromises()
    expect(apiMocks.saveWicketData).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('ignores a material palette from the previous product row', async () => {
    let resolve!: (value: { colors: { id: number; name: string; hex: null; image: null }[] }) => void
    apiMocks.getProfnastilColors.mockReturnValueOnce(new Promise(done => { resolve = done }))
    const calc = useCalculation()
    calc.idFacade.value = 7
    calc.colorFacadeId.value = 8
    calc.colorFacade.value = 'Исторический цвет'
    const wrapper = mountFacade()
    await flushPromises()
    expect(apiMocks.saveWicketData).not.toHaveBeenCalled()
    calc.productRowId.value = 99
    await flushPromises()
    resolve({ colors: [{ id: 999, name: 'Просроченный цвет', hex: null, image: null }] })
    await flushPromises()
    expect(wrapper.text()).not.toContain('Просроченный цвет')
    expect(calc.colorFacade.value).toBe('Исторический цвет')
    wrapper.unmount()
  })

  it('layers the shared color menu above surrounding content', async () => {
    const wrapper = mountFacade()
    await flushPromises()
    expect(wrapper.findComponent(ColorSelectMenu).exists()).toBe(false)
    await wrapper.get('tbody input[type="checkbox"]').setValue(true)
    await flushPromises()
    expect(wrapper.getComponent(ColorSelectMenu).getComponent(SelectMenuStub).props('b24ui').content).toContain('z-[1100]')
    wrapper.unmount()
  })

  beforeEach(() => {
    registerPreview.mockClear()
    sessionStorage.clear()
    setActivePinia(createPinia())
    const calc = useCalculation()
    calc.reset()
    calc.orderId.value = 42
    calc.productRowId.value = 70
    calc.modelId.value = '1'
    calc.materialFacadeGlob.value = 'Профнастил'
    apiMocks.getProfnastilTable.mockReset()
    apiMocks.getProfnastilTable.mockResolvedValue({
      table: [{ id: 7, drawingProfile: { kind: 'c8' }, drawingProfileProblem: null, name: 'Профлист С-8, 0,5 мм, Полиэстер', material: 'С-8', thickness: '0.5', typeOfCoating: 'Полиэстер' }],
      pagination: { page: 1, pageSize: 100, totalCount: 1, pageCount: 1 },
    })
    apiMocks.getProfnastilColors.mockReset()
    apiMocks.getProfnastilColors.mockResolvedValue({
      colors: [{ id: 8, name: 'RAL 8017', hex: '#442F29', image: '/colors/8017.webp' }],
    })
    apiMocks.saveWicketData.mockReset()
    apiMocks.saveWicketData.mockResolvedValue({ lockVersion: 1 })
    apiMocks.recalculate.mockReset()
  })

  it.each([
    [9, T9ProfnastilFacade],
  ] as const)('keeps the coating preview after confirming a model %i material', async (model, component) => {
    const calc = useCalculation()
    calc.modelId.value = String(model)
    apiMocks.getProfnastilTable.mockResolvedValue({
      table: [{ id: 7, name: 'Профнастил', material: 'С-8', thickness: '0.5', typeOfCoating: 'Полиэстер',
        coatingHex: '#442F29', coatingImage: '/coatings/polyester.webp' }],
      pagination: { page: 1, pageSize: 100, pageCount: 1 },
    })
    const wrapper = mount(component, {
      global: { stubs: {
        B24Button: { props: ['label', 'disabled'], template: '<button :disabled="disabled">{{ label }}</button>' },
        MaterialFilterMenu: true,
      } },
    })
    await flushPromises()
    const preview = registerPreview.mock.lastCall![0]
    await wrapper.get('tbody input[type="checkbox"]').setValue(true)
    expect(preview()).toMatchObject({ coatingFacadeHex: '#442F29', coatingFacadeImage: '/coatings/polyester.webp' })
    expect(calc.coatingFacadeHex.value).toBe('')
    expect(apiMocks.saveWicketData).not.toHaveBeenCalled()

    await wrapper.findAll('button').find(button => button.text() === 'Далее')!.trigger('click')
    await flushPromises()
    expect(calc.coatingFacadeHex.value).toBe('#442F29')
    expect(calc.coatingFacadeImage.value).toBe('/coatings/polyester.webp')
    wrapper.unmount()
  })

  it('retains the color from the current material palette despite a late response for the previous row', async () => {
    const row = { id: 7, name: 'Профнастил', material: 'С-8', thickness: '0.5', typeOfCoating: 'Полиэстер' }
    apiMocks.getProfnastilTable.mockResolvedValue({
      table: [row, { ...row, id: 9, material: 'С-9' }, { ...row, id: 10, material: 'С-10' }],
      pagination: { page: 1, pageSize: 100, totalCount: 3, pageCount: 1 },
    })
    let resolvePrevious!: (palette: { colors: [] }) => void
    apiMocks.getProfnastilColors.mockImplementation(async (_model, id) => {
      if (id === 9) return new Promise(resolve => { resolvePrevious = resolve })
      return { colors: [{ id: 8, name: id === 10 ? 'Новая подпись цвета' : 'RAL 8017' }] }
    })
    const wrapper = mountFacade()
    await flushPromises()
    const selectRow = async (label: string) => {
      await wrapper.findAll('tbody tr').find(tr => tr.text().includes(label))!.get('input[type="checkbox"]').setValue(true)
      await flushPromises()
    }
    await selectRow('С-8')
    await wrapper.get('select').setValue('8')
    await selectRow('С-9')
    await selectRow('С-10')
    resolvePrevious({ colors: [] })
    await flushPromises()

    expect(wrapper.get('select').element).toHaveProperty('value', '8')
    await wrapper.findAll('button').find(button => button.text() === 'Далее')!.trigger('click')
    await flushPromises()
    expect(apiMocks.saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({
      idFacade: 10, colorFacadeId: 8, colorFacade: 'Новая подпись цвета',
    }))
  })

  it('uses the shared required filling color rule', () => {
    expect(form).toContain("import { hasRequiredFillingColor } from '../shared/fillingColorValidation'")
    expect(form).toContain('hasRequiredFillingColor(selectedColorId.value, selectedColor.value?.name')
    expect(form).not.toContain('colors.value.length > 0 && selectedColorId.value === null')
  })

  it('blocks every navigation path while color saving is pending or failed', () => {
    expect(form).toContain('useWicketStepDraft(calc.getCurrentProductRowContext()')
    expect(form).toContain('!draft.hasChanges() && !appearanceSaving.value')
    expect(form).toContain('defineExpose({ validateBeforeLeave:')
    expect(form).toContain('data-testid="appearance-save-retry"')
  })

  it('keeps the newly persisted color in calculation state after a successful save', async () => {
    const wrapper = mountFacade()
    await flushPromises()
    await wrapper.get('tbody input[type="checkbox"]').setValue(true)
    await flushPromises()
    await wrapper.get('select').setValue('8')
    await flushPromises()
    expect(apiMocks.saveWicketData).not.toHaveBeenCalled()
    await wrapper.findAll('button').find(button => button.text() === 'Далее')!.trigger('click')
    await flushPromises()

    const calc = useCalculation()
    expect(calc.colorFacadeId.value).toBe(8)
    expect(calc.fillingProfileFacade.value).toEqual({ kind: 'c8' })
    expect(calc.fillingProfileFacadeProblem.value).toBeNull()
    expect(calc.colorFacade.value).toBe('RAL 8017')
    expect(apiMocks.saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ colorFacadeId: 8 }))
  })

  it('retries the color chosen by the user after a rejected save', async () => {
    const wrapper = mountFacade()
    await flushPromises()
    await wrapper.get('tbody input[type="checkbox"]').setValue(true)
    await flushPromises()
    apiMocks.saveWicketData.mockRejectedValueOnce(new Error('network unavailable'))
    await wrapper.get('select').setValue('8')
    await flushPromises()
    expect(apiMocks.saveWicketData).not.toHaveBeenCalled()
    await wrapper.findAll('button').find(button => button.text() === 'Далее')!.trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="appearance-save-error"]').exists()).toBe(true)
    apiMocks.saveWicketData.mockResolvedValueOnce({ lockVersion: 2 })
    await wrapper.get('[data-testid="appearance-save-retry"]').trigger('click')
    await flushPromises()

    const calc = useCalculation()
    expect(calc.colorFacadeId.value).toBe(8)
    expect(calc.colorFacade.value).toBe('RAL 8017')
    expect(apiMocks.saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ colorFacadeId: 8 }))
    expect(wrapper.find('[data-testid="appearance-save-error"]').exists()).toBe(false)
  })
})
