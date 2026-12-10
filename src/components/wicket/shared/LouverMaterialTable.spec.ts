import { mount } from '@vue/test-utils'
import { expect, it } from 'vitest'
import type { LouverMaterial } from '../../../app/api/wicket'
import MaterialFilterMenu from './MaterialFilterMenu.vue'
import LouverMaterialTable from './LouverMaterialTable.vue'

const first: LouverMaterial = { id: 1, louverTypeId: 2, material: 'Сталь', marking: '100', manufacturerId: 10, manufacturerName: 'Завод', louverFormId: 20, formName: 'Форма', layoutCode: 'classic', installationStep: 90, price: 1250.5, typeOfCoatingId: 30, typeOfCoating: 'Покрытие', colors: [] }
const second: LouverMaterial = { ...first, id: 2, manufacturerId: 11, louverFormId: 21, typeOfCoatingId: 31 }
const create = (props = {}, slots = {}) => mount(LouverMaterialTable, {
  props: { rows: [first, second], selectedId: null, loading: false, ...props },
  slots,
  global: { stubs: { MaterialFilterMenu: true } },
})

it('renders five columns and selects by ID only through checkboxes', async () => {
  const wrapper = create({ selectedId: 2 })
  expect(wrapper.findAll('thead th')).toHaveLength(5)
  expect(wrapper.text()).toContain('Цена за пог. м')
  expect(wrapper.text().replace(/\s/g, ' ')).toContain('1 250,50 ₽')
  expect(wrapper.findAll('tbody tr')[1]!.classes()).toContain('selected')
  await wrapper.findAll('tbody tr')[0]!.trigger('click')
  await wrapper.findAll('tbody tr')[0]!.trigger('keydown', { key: 'Enter' })
  await wrapper.findAll('tbody tr')[1]!.trigger('click')
  expect(wrapper.emitted('select')).toBeUndefined()
  expect(wrapper.emitted('deselect')).toBeUndefined()
  await wrapper.findAll('tbody input')[0]!.setValue(true)
  expect(wrapper.emitted('select')).toEqual([[first]])
  const selected = wrapper.findAll('tbody input')[1]!
  await selected.setValue(false)
  expect((selected.element as HTMLInputElement).checked).toBe(true)
  expect(wrapper.emitted('deselect')).toBeUndefined()
})

it('filters available rows by manufacturer, form and coating IDs despite identical captions', async () => {
  for (const index of [0, 1, 2]) {
    const wrapper = create()
    const filters = wrapper.findAllComponents(MaterialFilterMenu)
    expect(filters).toHaveLength(3)
    expect(filters[index]!.props('options')).toHaveLength(2)
    filters[index]!.vm.$emit('update:modelValue', [String([11, 21, 31][index])])
    await wrapper.vm.$nextTick()
    expect(wrapper.findAll('tbody tr')).toHaveLength(1)
    await wrapper.get('tbody input').setValue(true)
    expect(wrapper.emitted('select')?.[0]).toEqual([second])
  }
})

it('accepts multiple IDs within one filter and combines different filters', async () => {
  const wrapper = create()
  const [manufacturer, form] = wrapper.findAllComponents(MaterialFilterMenu)
  manufacturer!.vm.$emit('update:modelValue', ['10', '11'])
  await wrapper.vm.$nextTick()
  expect(wrapper.findAll('tbody tr[data-material-id]')).toHaveLength(2)
  form!.vm.$emit('update:modelValue', ['21'])
  await wrapper.vm.$nextTick()
  expect(wrapper.get('tbody tr').attributes('data-material-id')).toBe('2')
})

it('blocks mouse, keyboard and checkbox selection when disabled or loading', async () => {
  for (const state of [{ disabled: true }, { loading: true }]) {
    const wrapper = create(state)
    expect(wrapper.findAllComponents(MaterialFilterMenu).every(filter => filter.props('disabled') === true)).toBe(true)
    for (const row of wrapper.findAll('tbody tr[data-material-id]')) {
      await row.trigger('click')
      await row.trigger('keydown', { key: 'Enter' })
      await row.get('input').trigger('change')
    }
    expect(wrapper.emitted('select')).toBeUndefined()
    expect(wrapper.emitted('deselect')).toBeUndefined()
  }
})

it('distinguishes loading from empty states', async () => {
  const wrapper = create({ rows: [], loading: true })
  expect(wrapper.get('tbody td').attributes('colspan')).toBe('5')
  expect(wrapper.text()).toContain('Загрузка')
  expect(wrapper.text()).not.toContain('Нет данных')
  await wrapper.setProps({ loading: false })
  expect(wrapper.text()).toContain('Нет данных')
})

it('sorts visible material columns in both directions and keeps selection by ID', async () => {
  const wrapper = create({ rows: [{ ...first, price: 250 }, { ...second, price: 80 }], selectedId: 1 })
  expect(wrapper.findAll('thead th').map(cell => cell.text())).toEqual(['Выбор ↕', 'Наименование ↕', 'Форма ↕', 'Тип покрытия ↕', 'Цена за пог. м ↓'])
  expect(wrapper.findAll('tbody tr').map(row => row.attributes('data-material-id'))).toEqual(['1', '2'])
  await wrapper.get('[data-material-sort="price"]').trigger('click')
  expect(wrapper.findAll('tbody tr').map(row => row.attributes('data-material-id'))).toEqual(['2', '1'])
  expect(wrapper.get('th[aria-sort="ascending"]').text()).toContain('Цена')
  expect(wrapper.findAll('tbody tr')[1]!.classes()).toContain('selected')
  await wrapper.get('[data-material-sort="price"]').trigger('click')
  expect(wrapper.findAll('tbody tr').map(row => row.attributes('data-material-id'))).toEqual(['1', '2'])
  expect(wrapper.get('th[aria-sort="descending"]').text()).toContain('Цена')
  await wrapper.get('[data-material-sort="formName"]').trigger('click')
  expect(wrapper.get('th[aria-sort="ascending"]').text()).toContain('Форма')
})

it('keeps the color below the selected material across sorting and filtering', async () => {
  const wrapper = create({ selectedId: 1 }, { appearance: '<label>Цвет <input type="text"></label>' })
  const assertColorRow = () => {
    const row = wrapper.get('tbody tr[data-material-id="1"]').element
    const cell = wrapper.get('tbody td[colspan="5"]')
    expect(cell.element.parentElement).toBe(row.nextElementSibling)
    expect(cell.text()).toContain('Цвет')
    expect(wrapper.findAll('tbody input[type="text"]')).toHaveLength(1)
  }

  assertColorRow()
  await wrapper.get('[data-material-sort="price"]').trigger('click')
  assertColorRow()
  wrapper.getComponent(MaterialFilterMenu).vm.$emit('update:modelValue', ['11'])
  await wrapper.vm.$nextTick()
  assertColorRow()
  expect(wrapper.findAll('tbody tr[data-material-id]').map(row => row.attributes('data-material-id'))).toEqual(['1', '2'])
  await wrapper.setProps({ selectedId: null })
  expect(wrapper.find('tbody input[type="text"]').exists()).toBe(false)
})
