import { defineComponent } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ProfnastilRow } from '../../../app/api/wicket'
import { useCalculation } from '../../../composables/useCalculation'
import ProfnastilYard from './ProfnastilYard.vue'

const apiMocks = vi.hoisted(() => ({
  getProfnastilTable: vi.fn(),
  getFillingAppearanceOptions: vi.fn(),
  saveWicketData: vi.fn(),
  recalculate: vi.fn(),
}))

vi.mock('../../../app/api/wicket', async importOriginal => ({
  ...await importOriginal<typeof import('../../../app/api/wicket')>(),
  getProfnastilTable: apiMocks.getProfnastilTable,
  getFillingAppearanceOptions: apiMocks.getFillingAppearanceOptions,
  saveWicketData: apiMocks.saveWicketData,
  recalculate: apiMocks.recalculate,
}))

const SelectMenuStub = defineComponent({
  name: 'B24SelectMenu',
  props: ['modelValue', 'items'],
  emits: ['update:modelValue'],
  template: `
    <select :value="modelValue ?? ''" @change="$emit('update:modelValue', $event.target.value)">
      <option value="">Не выбран</option>
      <option v-for="item in items" :key="item.id" :value="item.id">{{ item.label }}</option>
    </select>
  `,
})

const MaterialFilterMenuStub = defineComponent({
  name: 'MaterialFilterMenu',
  props: ['label'],
  template: '<button class="filter-stub">{{ label }}</button>',
})

const ButtonStub = defineComponent({
  name: 'B24Button',
  props: ['label', 'disabled'],
  emits: ['click'],
  template: '<button :data-label="label" :disabled="disabled" @click="$emit(\'click\')">{{ label }}<slot /></button>',
})

const rows: ProfnastilRow[] = [
  { id: 17, manufacturerId: 4, manufacturerName: 'Двор-Профиль', drawingProfile: { kind: 'c8' }, drawingProfileProblem: null, name: 'Профлист C8, 0,5 мм, Полиэстер', material: 'Профлист C8', thickness: '0.5', typeOfCoating: 'Полиэстер' },
  { id: 21, manufacturerId: 5, manufacturerName: 'Другой производитель', drawingProfile: { kind: 'c20' }, drawingProfileProblem: null, name: 'Профлист C10, 0,6 мм, Пурал', material: 'Профлист C10', thickness: '0.6', typeOfCoating: 'Пурал' },
]

function mountYard() {
  return mount(ProfnastilYard, {
    global: {
      stubs: {
        B24Modal: true,
        Modal: true,
        B24Button: ButtonStub,
        Button: ButtonStub,
        B24SelectMenu: SelectMenuStub,
        SelectMenu: SelectMenuStub,
        MaterialFilterMenu: MaterialFilterMenuStub,
      },
    },
  })
}

describe('ProfnastilYard', () => {
  it('ignores a late material catalog response after the product row context changes', async () => {
    let resolve!: (value: unknown) => void
    apiMocks.getProfnastilTable.mockReturnValueOnce(new Promise(done => { resolve = done }))
    const wrapper = mountYard()
    const calc = useCalculation()
    calc.productRowId.value = 99
    calc.fillingProfileYard.value = { kind: 'mp20' }
    await flushPromises()
    resolve({ table: [{ id: 997, name: 'Просроченный каталог', material: 'Просроченный каталог', form: 'Форма', thickness: '0.45', typeOfCoating: 'Покрытие', drawingProfile: { kind: 'c8' }, drawingProfileProblem: null }],
      pagination: { page: 1, pageSize: 100, totalCount: 1, pageCount: 1 } })
    await flushPromises()
    expect(wrapper.text()).not.toContain('Просроченный каталог')
    expect(calc.fillingProfileYard.value).toEqual({ kind: 'mp20' })
    wrapper.unmount()
  })

  it('selects and clears explicit profile metadata atomically without affecting the other side', async () => {
    const calc = useCalculation()
    calc.fillingProfileFacade.value = { kind: 'mp20' }
    const wrapper = mountYard()
    await flushPromises()
    await wrapper.get('tbody input[type="checkbox"]').setValue(true)
    await flushPromises()
    await wrapper.get('[data-testid="appearance-color"]').setValue('9')
    await flushPromises()
    await wrapper.get('[data-label="Далее"]').trigger('click')
    await flushPromises()
    expect(calc.fillingProfileYard.value).toEqual({ kind: 'c8' })
    expect(calc.fillingProfileYardProblem.value).toBeNull()
    calc.resetYardFilling()
    expect(calc.fillingProfileYard.value).toBeNull()
    expect(calc.fillingProfileYardProblem.value).toBeNull()
    expect(calc.fillingProfileFacade.value).toEqual({ kind: 'mp20' })
  })

  beforeEach(() => {
    sessionStorage.clear()
    setActivePinia(createPinia())
    const calc = useCalculation()
    calc.reset()
    calc.orderId.value = 42
    calc.productRowId.value = 70
    calc.modelId.value = '1'
    calc.materialYardGlob.value = 'profnastil'
    apiMocks.getProfnastilTable.mockReset()
    apiMocks.getProfnastilTable.mockResolvedValue({
      table: rows,
      pagination: { page: 1, pageSize: 100, totalCount: rows.length, pageCount: 1 },
    })
    apiMocks.getFillingAppearanceOptions.mockReset()
    apiMocks.getFillingAppearanceOptions.mockResolvedValue({
      manufacturers: [{ id: 4, name: 'Двор-Профиль' }],
      colors: [
        { id: 9, name: 'RAL 9003', hex: '#F4F4F4', image: '/colors/9003.webp' },
        { id: 10, name: 'RAL 7016', hex: '#383E42', image: '/colors/7016.webp' },
      ],
    })
    apiMocks.saveWicketData.mockReset()
    apiMocks.saveWicketData.mockResolvedValue({ lockVersion: 1 })
    apiMocks.recalculate.mockReset()
    apiMocks.recalculate.mockResolvedValue({ priceDealer: '900.00', priceRetail: '1200.00' })
  })

  it('inherits manufacturer from the selected profile type without a separate picker', async () => {
    const wrapper = mountYard()
    await flushPromises()

    await wrapper.get('tbody input[type="checkbox"]').setValue(true)
    await flushPromises()
    const colorCell = wrapper.get('.appearance-fields').element.closest('td')
    expect(colorCell?.getAttribute('colspan')).toBe('5')
    expect(colorCell?.closest('tr')).toBe(wrapper.get('tbody tr.selected').element.nextElementSibling)
    expect(wrapper.get('.appearance-fields').classes()).toContain('full-width')

    expect(wrapper.find('[data-testid="appearance-manufacturer"]').exists()).toBe(false)
    await wrapper.get('[data-testid="appearance-color"]').setValue('9')
    await flushPromises()
    expect(apiMocks.saveWicketData).not.toHaveBeenCalled()
    await wrapper.get('[data-label="Далее"]').trigger('click')
    await flushPromises()

    expect(apiMocks.getFillingAppearanceOptions).toHaveBeenCalledWith('1', 'profnastil', 17)
    const payload = apiMocks.saveWicketData.mock.lastCall?.[0]
    expect(payload).toMatchObject({
      idYard: 17,
      manufacturerYardId: 4,
      materialSupplierYard: 'Двор-Профиль',
      colorYardId: 9,
      colorYard: 'RAL 9003',
      colorYardHex: '#F4F4F4',
      colorYardImage: '/colors/9003.webp',
    })
    expect(useCalculation().data.value.find(block => block.blockName === 'Заполнение (двор)')?.params)
      .toContainEqual({ paramCode: 'materialManufacturer', name: 'Производитель материала', value: 'Двор-Профиль' })
    expect(useCalculation().data.value.find(block => block.blockCode === 'fillingYard')?.params.filter(param => param.paramCode === 'materialManufacturer')).toHaveLength(1)
  })

  it('uses the same producer ID after labels change and preserves saved producer on hydration', async () => {
    const calc = useCalculation()
    calc.idYard.value = 17
    calc.manufacturerYardId.value = 88
    calc.materialSupplierYard.value = 'Исторический производитель'
    const wrapper = mountYard()
    await flushPromises()
    expect(calc.manufacturerYardId.value).toBe(88)
    expect(calc.materialSupplierYard.value).toBe('Исторический производитель')
    const renamed = { ...rows[1]!, manufacturerId: 4, manufacturerName: 'Новое имя', material: 'Новое название типа', name: 'Новая подпись' }
    apiMocks.getProfnastilTable.mockResolvedValue({ table: [renamed], pagination: { page: 1, pageSize: 100, totalCount: 1, pageCount: 1 } })
    wrapper.unmount()
    const next = mountYard()
    await flushPromises()
    await next.findAll('tbody input[type="checkbox"]')[1]!.setValue(true)
    await flushPromises()
    await next.get('[data-testid="appearance-color"]').setValue('9')
    await flushPromises()
    await next.get('[data-label="Далее"]').trigger('click')
    await flushPromises()
    expect(apiMocks.saveWicketData.mock.lastCall?.[0]).toMatchObject({ idYard: 21, manufacturerYardId: 4, materialSupplierYard: 'Новое имя' })
    next.unmount()
  })

  it('inherits the next type manufacturer and clears every color field before saving another product', async () => {
    const wrapper = mountYard()
    await flushPromises()
    await wrapper.get('tbody input[type="checkbox"]').setValue(true)
    await flushPromises()
    expect(wrapper.find('[data-testid="appearance-manufacturer"]').exists()).toBe(false)
    await wrapper.get('[data-testid="appearance-color"]').setValue('9')
    await flushPromises()
    await wrapper.get('[data-label="Далее"]').trigger('click')
    await flushPromises()
    apiMocks.saveWicketData.mockClear()

    await wrapper.findAll('tbody input[type="checkbox"]')[1]!.setValue(true)
    await flushPromises()

    expect(apiMocks.saveWicketData).not.toHaveBeenCalled()
    expect((wrapper.get('[data-label="Далее"]').element as HTMLButtonElement).disabled).toBe(true)
    await wrapper.get('[data-testid="appearance-color"]').setValue('9')
    await flushPromises()
    await wrapper.get('[data-label="Далее"]').trigger('click')
    await flushPromises()
    expect(apiMocks.saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ colorYardId: 9 }))
    expect(wrapper.emitted('next')).toHaveLength(2)
  })

  it('does not recalculate the price when saving an appearance change fails', async () => {
    const calc = useCalculation()
    calc.updatePriceBlock('900.00', '1200.00')
    const wrapper = mountYard()
    await flushPromises()
    await wrapper.get('tbody input[type="checkbox"]').setValue(true)
    await flushPromises()
    apiMocks.recalculate.mockClear()
    apiMocks.saveWicketData.mockRejectedValueOnce(new Error('network unavailable'))
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})

    await wrapper.get('[data-testid="appearance-color"]').setValue('9')
    await flushPromises()
    await wrapper.get('[data-label="Далее"]').trigger('click')
    await flushPromises()

    expect(apiMocks.recalculate).not.toHaveBeenCalled()
    expect(calc.priceRetail.value).toBe('1200.00')
    expect(calc.manufacturerYardId.value).toBeNull()
    expect(calc.materialSupplierYard.value).toBe('')
    expect(calc.data.value.find(block => block.blockName === 'Заполнение (двор)')).toBeUndefined()
    expect(wrapper.get('[data-testid="appearance-save-error"]').text()).toContain('Не удалось сохранить')
    warning.mockRestore()
  })

  it('rolls back a failed appearance save and retries the selected values after pagination', async () => {
    apiMocks.getProfnastilTable.mockImplementation(async (_modelId, _filters, page) => ({
      table: page === 2 ? [rows[1]] : [rows[0]],
      pagination: { page, pageSize: 1, totalCount: 2, pageCount: 2 },
    }))
    const wrapper = mountYard()
    await flushPromises()
    await wrapper.get('tbody input[type="checkbox"]').setValue(true)
    await flushPromises()
    expect(wrapper.find('[data-testid="appearance-manufacturer"]').exists()).toBe(false)
    await flushPromises()
    apiMocks.saveWicketData.mockRejectedValueOnce(new Error('network unavailable'))
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})

    await wrapper.get('[data-testid="appearance-color"]').setValue('10')
    await flushPromises()
    await wrapper.get('[data-label="Далее"]').trigger('click')
    await flushPromises()

    const calc = useCalculation()
    expect(calc.colorYardId.value).toBeNull()
    expect(calc.colorYard.value).toBe('')
    expect(calc.colorYardHex.value).toBe('')
    expect(calc.colorYardImage.value).toBe('')
    expect(calc.data.value.find(block => block.blockName === 'Заполнение (двор)')).toBeUndefined()
    expect(wrapper.emitted('next')).toBeUndefined()

    expect(wrapper.emitted('next')).toBeUndefined()
    await wrapper.findAll('button').find(button => button.text() === '›')!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('страница 2 из 2')
    const error = wrapper.get('[data-testid="appearance-save-error"]')
    expect(error.text()).toContain('Не удалось сохранить')
    expect(wrapper.get('table').element.compareDocumentPosition(error.element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    await wrapper.get('[data-testid="appearance-save-retry"]').trigger('click')
    await flushPromises()

    expect(apiMocks.saveWicketData.mock.lastCall?.[0]).toMatchObject({
      idYard: 17,
      manufacturerYardId: 4,
      colorYardId: 10,
      colorYard: 'RAL 7016',
    })
    expect(calc.colorYardId.value).toBe(10)
    expect(calc.colorYard.value).toBe('RAL 7016')
    expect(wrapper.find('[data-testid="appearance-save-error"]').exists()).toBe(false)
    expect((wrapper.get('[data-label="Далее"]').element as HTMLButtonElement).disabled).toBe(false)
    warning.mockRestore()
  })

  it('blocks Continue while an appearance save is pending', async () => {
    const wrapper = mountYard()
    await flushPromises()
    await wrapper.get('tbody input[type="checkbox"]').setValue(true)
    await flushPromises()
    let resolveSave!: (value: { lockVersion: number }) => void
    apiMocks.saveWicketData.mockImplementationOnce(() => new Promise(resolve => {
      resolveSave = resolve
    }))

    await wrapper.get('[data-testid="appearance-color"]').setValue('9')
    await wrapper.get('[data-label="Далее"]').trigger('click')
    await flushPromises()
    await wrapper.vm.$nextTick()
    expect((wrapper.get('[data-label="Далее"]').element as HTMLButtonElement).disabled).toBe(true)
    expect(wrapper.emitted('next')).toBeUndefined()

    resolveSave({ lockVersion: 2 })
    await flushPromises()
    expect((wrapper.get('[data-label="Далее"]').element as HTMLButtonElement).disabled).toBe(false)
    await wrapper.get('[data-label="Далее"]').trigger('click')
    expect(wrapper.emitted('next')).toHaveLength(1)
  })
})
