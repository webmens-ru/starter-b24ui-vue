import { defineComponent } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SidingRow } from '../../../app/api/wicket'
import { useCalculation } from '../../../composables/useCalculation'
import SidingYard from './SidingYard.vue'

const apiMocks = vi.hoisted(() => ({
  getSidingTable: vi.fn(),
  getFillingAppearanceOptions: vi.fn(),
  saveWicketData: vi.fn(),
  recalculate: vi.fn(),
}))

vi.mock('../../../app/api/wicket', async importOriginal => ({
  ...await importOriginal<typeof import('../../../app/api/wicket')>(),
  getSidingTable: apiMocks.getSidingTable,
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
  props: ['label', 'dataKey', 'modelValue'],
  emits: ['update:modelValue'],
  template: '<button class="filter-stub">{{ label }}</button>',
})

const ButtonStub = defineComponent({
  name: 'B24Button',
  props: ['label', 'disabled'],
  emits: ['click'],
  template: '<button :data-label="label" :disabled="disabled" @click="$emit(\'click\')">{{ label }}<slot /></button>',
})

const rows: SidingRow[] = [
  { id: 17, priceM2: '1250.50', manufacturerId: 4, manufacturerName: 'Двор-Профиль', sidingTypeMarking: 'Маркировка из справочника', sidingFormCode: '01', sidingFormTitle: 'Профиль с переименованной подписью', drawingProfile: { kind: 'logSiding' }, drawingProfileProblem: null, material: '* Бревно', form: 'Гладкая', typeOfCoating: 'Глянец' },
  { id: 21, manufacturerId: 6, manufacturerName: 'New producer', drawingProfile: { kind: 'shipLap' }, drawingProfileProblem: null, material: 'Доска', form: 'Накатка', typeOfCoating: 'Матовый' },
]

function mountYard() {
  return mount(SidingYard, {
    global: {
      stubs: {
        B24Button: ButtonStub,
        Button: ButtonStub,
        B24Modal: true,
        Modal: true,
        B24SelectMenu: SelectMenuStub,
        SelectMenu: SelectMenuStub,
        MaterialFilterMenu: MaterialFilterMenuStub,
      },
    },
  })
}

describe('SidingYard', () => {
  it('ignores a late material catalog response after the product row context changes', async () => {
    let resolve!: (value: unknown) => void
    apiMocks.getSidingTable.mockReturnValueOnce(new Promise(done => { resolve = done }))
    const wrapper = mountYard()
    const calc = useCalculation()
    calc.productRowId.value = 99
    calc.fillingProfileYard.value = { kind: 'mp20' }
    await flushPromises()
    resolve({ table: [{ id: 997, name: 'Просроченный каталог', material: 'Просроченный каталог', form: 'Форма', thickness: '0.45', typeOfCoating: 'Покрытие', drawingProfile: { kind: 'logSiding' }, drawingProfileProblem: null }],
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
    expect(wrapper.findAll('tbody tr')[0]?.findAll('td').slice(-1)[0]?.text().replace(/\s/g, ' ')).toBe('1 250,50 ₽')

    await wrapper.get('tbody input[type="checkbox"]').setValue(true)
    await flushPromises()
    await wrapper.get('[data-testid="appearance-color"]').setValue('9')
    await flushPromises()
    await wrapper.get('[data-label="Далее"]').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('tbody tr')[0]?.findAll('td').slice(-1)[0]?.text().replace(/\s/g, ' ')).toBe('1 250,50 ₽')
    expect(calc.fillingProfileYard.value).toEqual({ kind: 'logSiding' })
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
    calc.fillSide.value = 2
    calc.materialYardGlob.value = 'Сайдинг'
    calc.manufacturerFacadeId.value = 30
    calc.materialSupplierFacade.value = 'Сохранённый фасад'
    calc.colorFacadeId.value = 80
    calc.colorFacade.value = 'Сохранённый цвет фасада'
    calc.colorFacadeHex.value = '#080808'
    calc.colorFacadeImage.value = '/colors/facade.webp'
    apiMocks.getSidingTable.mockReset()
    apiMocks.getSidingTable.mockResolvedValue({
      table: rows,
      pagination: { page: 1, pageSize: 100, totalCount: rows.length, pageCount: 1 },
    })
    apiMocks.getFillingAppearanceOptions.mockReset()
    apiMocks.getFillingAppearanceOptions.mockResolvedValue({
      manufacturers: [{ id: 4, name: 'Двор-Профиль' }],
      colors: [
        { id: 9, name: 'RAL 9003', hex: '#F4F4F4', image: '/colors/9003.webp' },
        { id: 10, name: 'RAL 7016', hex: '#383E42', image: '/colors/7016.webp' },
        { id: 11, name: 'RAL 7024', hex: '#45494E', image: '/colors/7024.webp' },
      ],
    })
    apiMocks.saveWicketData.mockReset()
    apiMocks.saveWicketData.mockResolvedValue({ lockVersion: 1 })
    apiMocks.recalculate.mockReset()
  })

  it('uses type-owned manufacturer without a separate manufacturer selector', async () => {
    const data = rows.map((row, index) => ({ ...row, manufacturerId: index === 0 ? 73 : 74, manufacturerName: 'Renamed producer' }))
    apiMocks.getSidingTable.mockResolvedValueOnce({ table: data, pagination: { page: 1, pageSize: 100, totalCount: 2, pageCount: 1 } })
    const wrapper = mountYard()
    await flushPromises()
    await wrapper.get('tbody input[type="checkbox"]').setValue(true)
    await flushPromises()
    expect(wrapper.find('[data-testid="appearance-manufacturer"]').exists()).toBe(false)
    const calc = useCalculation()
    await wrapper.get('[data-testid="appearance-color"]').setValue('9')
    await flushPromises()
    await wrapper.get('[data-label="Далее"]').trigger('click')
    await flushPromises()
    expect(calc.manufacturerYardId.value).toBe(73)
    expect(calc.materialSupplierYard.value).toBe('Renamed producer')
    expect(apiMocks.saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ manufacturerYardId: 73, materialSupplierYard: 'Renamed producer' }))
    await wrapper.findAll('tbody input[type="checkbox"]')[1]!.setValue(true)
    await flushPromises()
    await wrapper.get('[data-testid="appearance-color"]').setValue('9')
    await flushPromises()
    await wrapper.get('[data-label="Далее"]').trigger('click')
    await flushPromises()
    expect(calc.manufacturerYardId.value).toBe(74)
    expect(calc.materialSupplierYard.value).toBe('Renamed producer')
    wrapper.unmount()
  })

  it('loads colors for the selected yard siding ID', async () => {
    const wrapper = mountYard()
    await flushPromises()
    await wrapper.get('tbody input[type="checkbox"]').setValue(true)
    await flushPromises()
    expect(apiMocks.getFillingAppearanceOptions).toHaveBeenLastCalledWith('1', 'siding', 17)
    wrapper.unmount()
  })

  it('displays explicit siding form titles and keeps string codes separate from siding types', async () => {
    const wrapper = mountYard()
    await flushPromises()
    expect(wrapper.findAll('tbody tr')[0]?.findAll('td')[2]?.text()).toBe('Профиль с переименованной подписью')
    expect(wrapper.findAll('tbody tr')[1]?.findAll('td')[2]?.text()).toBe('—')
    const filter = wrapper.findAllComponents(MaterialFilterMenuStub).find(item => item.props('dataKey') === 'sidingForm')!
    filter.vm.$emit('update:modelValue', ['01'])
    await flushPromises()
    expect(apiMocks.getSidingTable).toHaveBeenLastCalledWith('1', expect.objectContaining({ sidingForm: ['01'], form: [] }), 1)
    wrapper.unmount()
  })

  it('uses all five columns for loading and empty states', async () => {
    let resolve!: (value: unknown) => void
    apiMocks.getSidingTable.mockReturnValueOnce(new Promise(done => { resolve = done }))
    const wrapper = mountYard()
    expect(wrapper.get('tbody td').attributes('colspan')).toBe('5')
    resolve({ table: [], pagination: { page: 1, pageSize: 100, totalCount: 0, pageCount: 1 } })
    await flushPromises()
    expect(wrapper.get('tbody td').text()).toBe('Нет данных')
    expect(wrapper.get('tbody td').attributes('colspan')).toBe('5')
    wrapper.unmount()
  })

  it('shows the full-width color field directly below the selected row', async () => {
    const wrapper = mountYard()
    await flushPromises()

    await wrapper.get('tbody input[type="checkbox"]').setValue(true)
    await flushPromises()

    const selected = wrapper.get('tbody tr.selected').element
    const colorCell = wrapper.get('tbody td[colspan="5"]')
    expect(colorCell.element.parentElement).toBe(selected.nextElementSibling)
    expect(colorCell.get('.appearance-fields').classes()).toContain('full-width')
  })

  it('saves yard product and appearance without changing facade state', async () => {
    const wrapper = mountYard()
    await flushPromises()

    expect(wrapper.get('tbody').text()).toContain('* Бревно')
    expect(wrapper.get('tbody').text()).not.toContain('Маркировка из справочника')
    expect(wrapper.findComponent(MaterialFilterMenuStub).props('dataKey')).toBe('material')
    expect(wrapper.findAll('.filter-stub').map(item => item.text())).toEqual([
      'Наименование',
      'Форма',
      'Тип покрытия',
    ])
    expect(wrapper.findAll('thead th').map(item => item.text())).toEqual([
      'Выбор ↕',
      'Наименование ↕',
      'Форма ↕',
      'Тип покрытия ↕',
      'Цена за м² ↓',
    ])

    await wrapper.get('tbody input[type="checkbox"]').setValue(true)
    await flushPromises()
    await wrapper.get('[data-testid="appearance-color"]').setValue('9')
    await flushPromises()
    expect(apiMocks.saveWicketData).not.toHaveBeenCalled()
    await wrapper.get('[data-label="Далее"]').trigger('click')
    await flushPromises()

    const payload = apiMocks.saveWicketData.mock.calls[apiMocks.saveWicketData.mock.calls.length - 1]?.[0]
    expect(payload).toMatchObject({
      idYard: 17,
      manufacturerYardId: 4,
      colorYardId: 9,
      materialYard: '* Бревно',
      formYard: 'Профиль с переименованной подписью',
      typeOfCoatingYard: 'Глянец',
      materialSupplierYard: 'Двор-Профиль',
      colorYard: 'RAL 9003',
    })
    const calc = useCalculation()
    expect(calc.colorYardHex.value).toBe('#F4F4F4')
    expect(calc.colorYardImage.value).toBe('/colors/9003.webp')
    expect({
      manufacturerId: calc.manufacturerFacadeId.value,
      manufacturer: calc.materialSupplierFacade.value,
      colorId: calc.colorFacadeId.value,
      color: calc.colorFacade.value,
      hex: calc.colorFacadeHex.value,
      image: calc.colorFacadeImage.value,
    }).toEqual({
      manufacturerId: 30,
      manufacturer: 'Сохранённый фасад',
      colorId: 80,
      color: 'Сохранённый цвет фасада',
      hex: '#080808',
      image: '/colors/facade.webp',
    })
  })

  it('keeps the yard color when the new siding palette contains it', async () => {
    const wrapper = mountYard()
    await flushPromises()
    await wrapper.get('tbody input[type="checkbox"]').setValue(true)
    await flushPromises()
    await wrapper.get('[data-testid="appearance-color"]').setValue('9')
    await flushPromises()
    await wrapper.get('[data-label="Далее"]').trigger('click')
    await flushPromises()

    const calc = useCalculation()
    calc.updatePriceBlock('900.00', '1200.00')
    apiMocks.recalculate.mockResolvedValue({ priceDealer: '975.00', priceRetail: '1300.00' })
    apiMocks.saveWicketData.mockClear()
    apiMocks.recalculate.mockClear()

    await wrapper.findAll('tbody input[type="checkbox"]')[1]!.setValue(true)
    await flushPromises()

    expect(apiMocks.saveWicketData).not.toHaveBeenCalled()
    expect(wrapper.get('[data-testid="appearance-color"]').element).toHaveProperty('value', '9')
    await wrapper.get('[data-label="Далее"]').trigger('click')
    await flushPromises()
    expect(apiMocks.saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ colorYardId: 9 }))
    expect(wrapper.emitted('next')).toHaveLength(2)
  })

  it('recalculates once after a successful yard appearance save and refreshes the stored price', async () => {
    const calc = useCalculation()
    calc.idYard.value = 17
    calc.materialYard.value = 'Бревно'
    calc.formYard.value = 'Гладкая'
    calc.typeOfCoatingYard.value = 'Глянец'
    calc.updatePriceBlock('900.00', '1200.00')
    apiMocks.recalculate.mockResolvedValue({ priceDealer: '1200.00', priceRetail: '1600.00' })

    const wrapper = mountYard()
    await flushPromises()
    apiMocks.saveWicketData.mockClear()
    apiMocks.recalculate.mockClear()

    await wrapper.get('[data-testid="appearance-color"]').setValue('9')
    await flushPromises()
    expect(apiMocks.saveWicketData).not.toHaveBeenCalled()
    await wrapper.get('[data-label="Далее"]').trigger('click')
    await flushPromises()

    expect(apiMocks.saveWicketData).toHaveBeenCalledTimes(1)
    expect(apiMocks.recalculate).toHaveBeenCalledTimes(1)
    expect(apiMocks.saveWicketData.mock.invocationCallOrder[0])
      .toBeLessThan(apiMocks.recalculate.mock.invocationCallOrder[0]!)
    expect(calc.priceDealer.value).toBe('1200.00')
    expect(calc.priceRetail.value).toBe('1600.00')
    expect(calc.data.value.find(block => block.blockName === 'Цена')?.params).toEqual([
      { paramCode: 'dealerPrice', name: 'Дилерская цена', value: '1200.00' },
      { paramCode: 'retailPrice', name: 'Рек. розн. цена', value: '1600.00' },
    ])
  })

  it('rolls back yard appearance and blocks navigation after a network save rejection', async () => {
    const calc = useCalculation()
    calc.idYard.value = 17
    calc.materialYard.value = 'Бревно'
    calc.formYard.value = 'Гладкая'
    calc.typeOfCoatingYard.value = 'Глянец'
    calc.manufacturerYardId.value = 4
    calc.materialSupplierYard.value = 'Двор-Профиль'
    calc.colorYardId.value = 9
    calc.colorYard.value = 'RAL 9003'
    calc.colorYardHex.value = '#F4F4F4'
    calc.colorYardImage.value = '/colors/9003.webp'
    calc.updatePriceBlock('900.00', '1200.00')

    const wrapper = mountYard()
    await flushPromises()
    apiMocks.saveWicketData.mockClear()
    apiMocks.recalculate.mockClear()
    let rejectSave!: (reason: unknown) => void
    apiMocks.saveWicketData.mockImplementationOnce(() => new Promise((_resolve, reject) => {
      rejectSave = reject
    }))

    await wrapper.get('[data-testid="appearance-color"]').setValue('10')
    await wrapper.get('[data-label="Далее"]').trigger('click')
    await flushPromises()
    await wrapper.vm.$nextTick()

    expect((wrapper.get('[data-label="Далее"]').element as HTMLButtonElement).disabled).toBe(true)
    rejectSave(new Error('network unavailable'))
    await flushPromises()

    expect(apiMocks.saveWicketData).toHaveBeenCalledTimes(1)
    expect(apiMocks.recalculate).not.toHaveBeenCalled()
    expect(calc.priceRetail.value).toBe('1200.00')
    expect({
      manufacturerId: calc.manufacturerYardId.value,
      manufacturer: calc.materialSupplierYard.value,
      colorId: calc.colorYardId.value,
      color: calc.colorYard.value,
      colorHex: calc.colorYardHex.value,
      colorImage: calc.colorYardImage.value,
    }).toEqual({
      manufacturerId: 4,
      manufacturer: 'Двор-Профиль',
      colorId: 9,
      color: 'RAL 9003',
      colorHex: '#F4F4F4',
      colorImage: '/colors/9003.webp',
    })
    expect(wrapper.get('[data-testid="appearance-save-error"]').text()).toContain('Не удалось сохранить')
    expect(wrapper.emitted('next')).toBeUndefined()
  })

  it('keeps the newest yard appearance while an earlier overlapping save rejects', async () => {
    const calc = useCalculation()
    calc.idYard.value = 17
    calc.materialYard.value = 'Бревно'
    calc.formYard.value = 'Гладкая'
    calc.typeOfCoatingYard.value = 'Глянец'
    calc.manufacturerYardId.value = 4
    calc.materialSupplierYard.value = 'Двор-Профиль'
    calc.colorYardId.value = 9
    calc.colorYard.value = 'RAL 9003'
    calc.colorYardHex.value = '#F4F4F4'
    calc.colorYardImage.value = '/colors/9003.webp'

    const wrapper = mountYard()
    await flushPromises()
    apiMocks.saveWicketData.mockClear()
    let rejectFirst!: (reason: unknown) => void
    let resolveSecond!: (value: { lockVersion: number }) => void
    apiMocks.saveWicketData
      .mockImplementationOnce(() => new Promise((_resolve, reject) => {
        rejectFirst = reject
      }))
      .mockImplementationOnce(() => new Promise(resolve => {
        resolveSecond = resolve
      }))

    const color = wrapper.get('[data-testid="appearance-color"]')
    await color.setValue('10')
    await color.setValue('11')
    expect(apiMocks.saveWicketData).not.toHaveBeenCalled()
    await wrapper.get('[data-label="Далее"]').trigger('click')
    await flushPromises()
    expect(apiMocks.saveWicketData).toHaveBeenCalledTimes(1)
    expect(calc.colorYardId.value).toBe(9)
    rejectFirst(new Error('save rejected'))
    await flushPromises()
    expect(wrapper.emitted('next')).toBeUndefined()
    await wrapper.get('[data-testid="appearance-save-retry"]').trigger('click')
    resolveSecond({ lockVersion: 3 })
    await flushPromises()
    expect(calc.colorYardId.value).toBe(11)
    expect(wrapper.emitted('next')).toHaveLength(1)
  })

  it('matches a restored string product ID to the numeric table row', async () => {
    const calc = useCalculation()
    calc.idYard.value = '17'
    calc.materialYard.value = 'Бревно'
    calc.formYard.value = 'Гладкая'
    calc.typeOfCoatingYard.value = 'Глянец'

    const wrapper = mountYard()
    await flushPromises()

    const renderedRows = wrapper.findAll('tbody tr')
    expect(renderedRows).toHaveLength(3)
    expect(renderedRows[1]!.get('td[colspan="5"]').find('.appearance-fields').exists()).toBe(true)
    expect((renderedRows[0]!.get('input').element as HTMLInputElement).checked).toBe(true)
  })
})
