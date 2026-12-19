import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import T4LamelFacade from './T4LamelFacade.vue'
import T4LamelYard from './T4LamelYard.vue'
import { useCalculation } from '../../../composables/useCalculation'
import { getLamelTable, saveWicketData } from '../../../app/api/wicket'

vi.mock('../../../app/api/wicket', async original => ({
  ...(await original<typeof import('../../../app/api/wicket')>()),
  getLamelTable: vi.fn(), saveWicketData: vi.fn().mockResolvedValue(undefined), recalculate: vi.fn(),
}))
const palette = [{ id: 3, name: 'Новый', label: 'Новый RAL', hex: '#112233' }]
const material = { id: 12, company: 'Завод', material: 'Сталь', width: 100, workingWidth: 77, reliefImage: '/lamel.svg', reliefAlongMode: 'repeat' as const, reliefAcrossMode: 'stretch' as const, typeOfCoating: 'Покрытие', color: 'Старый текст', colors: palette }
beforeEach(() => {
  sessionStorage.clear()
  setActivePinia(createPinia())
  vi.clearAllMocks()
  vi.mocked(getLamelTable).mockResolvedValue({ table: [material], pagination: { page: 1, pageSize: 100, totalCount: 1, pageCount: 1 } })
  const calc = useCalculation()
  calc.modelId.value = '4'
  calc.orderId.value = 1
  calc.productRowId.value = 2
  calc.priceRetail.value = ''
})
const global = { stubs: {
  B24Button: { props: ['label'], template: '<button>{{ label }}</button>' },
  B24Modal: true, MaterialFilterMenu: true, ColorSelectMenu: true,
} }
describe.each([['Facade', T4LamelFacade], ['Yard', T4LamelYard]] as const)('Type4 %s palette', (side, component) => {
  it('hydrates a historical inactive colour without saving or replacing its ID', async () => {
    const calc = useCalculation()
    calc[`id${side}`].value = 12
    calc[`color${side}Id`].value = 99
    calc[`color${side}`].value = 'Сохранённая подпись'
    const wrapper = mount(component, { global })
    await flushPromises()
    expect(saveWicketData).not.toHaveBeenCalled()
    expect(calc[`color${side}Id`].value).toBe(99)
    expect(wrapper.findComponent({ name: 'ColorSelectMenu' }).props('items')).toContainEqual(expect.objectContaining({ id: 99, disabled: true }))
    wrapper.unmount()
  })
  it('loads the saved palette independently of the visible page and filters', async () => {
    const calc = useCalculation()
    calc[`id${side}`].value = 12
    calc[`color${side}Id`].value = 3
    vi.mocked(getLamelTable).mockImplementation(async (_model, filters) => ({
      table: filters.materialIds ? [material] : [],
      pagination: { page: 1, pageSize: 100, totalCount: 101, pageCount: 2 },
    }))
    const wrapper = mount(component, { global })
    await flushPromises()
    expect(getLamelTable).toHaveBeenCalledWith('4', expect.objectContaining({ materialIds: [12], colors: [] }), 1)
    expect(wrapper.findComponent({ name: 'ColorSelectMenu' }).props('items')).toEqual(palette)
    const selected = wrapper.get('tbody tr.selected').element
    expect(wrapper.findAll('thead th').map(header => header.text())).toEqual([
      'Выбор ↕', 'Наименование ↕', 'Тип покрытия ↕', 'Цена за м² ↓',
    ])
    expect(selected.querySelectorAll('td')).toHaveLength(4)
    expect(selected.textContent).not.toContain('Старый текст')
    expect(wrapper.findAllComponents({ name: 'MaterialFilterMenu' }).map(filter => filter.props('label'))).toEqual(['Наименование', 'Тип покрытия'])
    const colorCell = wrapper.get('tbody td[colspan="4"]')
    expect(colorCell.element.parentElement).toBe(selected.nextElementSibling)
    expect(colorCell.findComponent({ name: 'ColorSelectMenu' }).exists()).toBe(true)
    expect(saveWicketData).not.toHaveBeenCalled()
    wrapper.unmount()
  })
  it('searches names across pages without changing the saved selection', async () => {
    const calc = useCalculation()
    calc[`id${side}`].value = 12
    const second = { ...material, id: 13, material: 'RH77M02' }
    vi.mocked(getLamelTable).mockImplementation(async (_model, filters, page) => ({
      table: filters.materialIds || page === 1 ? [material] : [second],
      pagination: { page: page ?? 1, pageSize: 1, totalCount: 2, pageCount: 2 },
    }))
    const wrapper = mount(component, { global })
    await flushPromises()
    expect(wrapper.get('tbody').text()).not.toContain('RH77M02')

    const filter = wrapper.findAllComponents({ name: 'MaterialFilterMenu' }).find(menu => menu.props('label') === 'Наименование')!
    expect(filter.props('searchPlaceholder')).toBe('Поиск по наименованию')
    expect(filter.props('options')).toContainEqual({ id: '13', name: 'RH77M02' })
    filter.vm.$emit('update:modelValue', ['13'])
    await flushPromises()
    expect(wrapper.findAll('tbody input').map(input => (input.element as HTMLInputElement).checked)).toEqual([false])
    expect(wrapper.get('tbody').text()).toContain('RH77M02')
    filter.vm.$emit('update:modelValue', [])
    await flushPromises()
    expect(wrapper.get('tbody tr.selected').text()).toContain('Сталь')
    expect(calc[`id${side}`].value).toBe(12)
    expect(saveWicketData).not.toHaveBeenCalled()
    wrapper.unmount()
  })
  it('restores a draft in the same row and keeps the selected color after a failed confirmation', async () => {
    const calc = useCalculation()
    const first = mount(component, { global })
    await flushPromises()
    await first.get('tbody input').setValue(true)
    first.findComponent({ name: 'ColorSelectMenu' }).vm.$emit('update:modelValue', 3)
    await flushPromises()
    expect(saveWicketData).not.toHaveBeenCalled()
    first.unmount()

    const reopened = mount(component, { global })
    await flushPromises()
    expect(reopened.findComponent({ name: 'ColorSelectMenu' }).props('modelValue')).toBe(3)
    const next = reopened.findAll('button').find(button => button.text() === 'Далее')!
    vi.mocked(saveWicketData).mockRejectedValueOnce(new Error('offline'))
    await next.trigger('click')
    await flushPromises()
    expect(reopened.emitted('next')).toBeUndefined()
    expect(calc[`id${side}`].value).not.toBe(12)
    await next.trigger('click')
    await flushPromises()
    expect(reopened.emitted('next')).toHaveLength(1)
    expect(calc[`id${side}`].value).toBe(12)
    reopened.unmount()
  })

  it('clears an incompatible FK on material selection and requires an explicit palette choice', async () => {
    const calc = useCalculation()
    calc[`id${side}`].value = 50
    calc[`color${side}Id`].value = 99
    calc[`color${side}`].value = 'История'
    const wrapper = mount(component, { global })
    await flushPromises()
    const choices = wrapper.findAll('tbody input')
    await choices[choices.length - 1]!.setValue(true)
    expect(calc[`color${side}Id`].value).toBe(99)
    expect(saveWicketData).not.toHaveBeenCalled()
    wrapper.findComponent({ name: 'ColorSelectMenu' }).vm.$emit('update:modelValue', 3)
    await flushPromises()
    expect(saveWicketData).not.toHaveBeenCalled()
    await wrapper.findAll('button').find(button => button.text() === 'Далее')!.trigger('click')
    await flushPromises()
    expect(calc[`lamelWorkingWidth${side}`].value).toBe(77)
    expect(calc[`relief${side}Image`].value).toBe('/lamel.svg')
    expect(calc[`color${side}Hex`].value).toBe('#112233')
    expect(calc[`color${side}Image`].value).toBe('')
    expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ [`id${side}`]: 12, [`color${side}Id`]: 3, [`color${side}`]: 'Новый RAL' }))
    wrapper.unmount()
  })
})
