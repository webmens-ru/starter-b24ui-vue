import { mount } from '@vue/test-utils'
import { expect, it } from 'vitest'
import FenceMaterialTable from './FenceMaterialTable.vue'

it('selects by material ID when display names are identical and preserves the saved row outside filters', async () => {
  const row = { drawingProfile: null, drawingProfileProblem: null, id: 17, name: 'Одинаково', material: '* Штакетник', company: 'Поставщик', profileMarking: 'Профиль 100×0,45', widthFence: 100, typeOfCoating: 'Покрытие', thickness: 0.45, price: '1250.50', fenceFormCode: 'c8', fenceFormName: 'Форма С8' }
  const saved = { ...row, id: 21 }
  const wrapper = mount(FenceMaterialTable, { props: {
    modelId: '3', rows: [row], selectedRow: saved, loading: false,
    filters: { typeOfCoating: [] },
    pagination: { page: 1, pageSize: 100, pageCount: 1, totalCount: 1 },
  }, global: { stubs: ['MaterialFilterMenu'] } })
  expect(wrapper.findAll('tbody tr')).toHaveLength(2)
  expect(wrapper.findAll('thead th')).toHaveLength(5)
  expect(wrapper.find('thead').text()).toContain('Тип покрытия')
  expect(wrapper.text()).toContain('Форма С8')
  expect(wrapper.text()).not.toContain('Профиль 100×0,45')
  expect(wrapper.text()).toContain('* Штакетник')
  expect(wrapper.find('thead').text()).not.toContain('Материал')
  expect(wrapper.find('thead').text()).toContain('Форма')
  expect(wrapper.find('thead').text()).toContain('Цена за 1 п.м.')
  expect(wrapper.findAll('tbody tr').map(row => row.findAll('td')[4]!.text().replace(/\s/g, ' '))).toEqual(['1 250,50 ₽', '1 250,50 ₽'])
  expect(wrapper.find('thead').text()).not.toContain('Толщина')
  await wrapper.findAll('tbody input')[1]!.setValue(true)
  expect(wrapper.emitted('select')?.[0]).toEqual([row])
  const selected = wrapper.findAll('tbody input')[0]!
  await selected.setValue(false)
  expect((selected.element as HTMLInputElement).checked).toBe(true)
  expect(wrapper.emitted('deselect')).toBeUndefined()
  await wrapper.findAll('tbody tr')[1]!.trigger('click')
  expect(wrapper.emitted('select')).toHaveLength(1)
  await wrapper.get('tbody tr.selected').trigger('click')
  expect(wrapper.emitted('deselect')).toBeUndefined()
  await wrapper.setProps({ selectedRow: { ...row, id: '17' } })
  expect(wrapper.findAll('tbody tr')).toHaveLength(1)
  expect(wrapper.get('tbody tr').classes()).toContain('selected')
})

it('passes model-specific filter URLs and emits coating IDs without using captions', async () => {
  const wrapper = mount(FenceMaterialTable, { props: {
    modelId: '3', rows: [], selectedRow: null, loading: false,
    filters: { typeOfCoating: [] },
    pagination: { page: 1, pageSize: 100, pageCount: 1, totalCount: 0 },
  }, global: { stubs: ['MaterialFilterMenu'] } })
  const filters = wrapper.findAllComponents({ name: 'MaterialFilterMenu' })
  expect(filters.map(filter => filter.props('dataKey'))).toEqual(['material', 'fenceForm', 'typeOfCoating'])
  expect(filters[2]!.props('url')).toContain('/type3/')
  filters[2]!.vm.$emit('update:modelValue', ['707'])
  expect(wrapper.emitted('update:filters')?.[0]).toEqual([{ typeOfCoating: ['707'] }])
  await wrapper.setProps({ modelId: '1' })
  expect(filters[2]!.props('url')).toContain('/type1/')
})

it('spans all five columns for loading and empty states', async () => {
  const wrapper = mount(FenceMaterialTable, { props: {
    modelId: '1', rows: [], selectedRow: null, loading: true,
    filters: { typeOfCoating: [] },
    pagination: { page: 1, pageSize: 100, pageCount: 1, totalCount: 0 },
  }, global: { stubs: ['MaterialFilterMenu'] } })
  expect(wrapper.get('tbody td').attributes('colspan')).toBe('5')
  await wrapper.setProps({ loading: false })
  expect(wrapper.get('tbody td').attributes('colspan')).toBe('5')
})


it('shows the restored material caption when profile metadata is unavailable', () => {
  const wrapper = mount(FenceMaterialTable, { props: {
    modelId: '3', rows: [], selectedRow: { id: 17, company: '', material: 'Сохранённый профиль', widthFence: 100, typeOfCoating: '' }, loading: false,
    filters: { typeOfCoating: [] }, pagination: { page: 1, pageSize: 100, pageCount: 1, totalCount: 0 },
  }, global: { stubs: ['MaterialFilterMenu'] } })
  expect(wrapper.get('tbody tr').text()).toContain('Сохранённый профиль')
})

it('uses material titles for the name filter and preserves the saved selection on reset', async () => {
  const saved = { id: 17, company: '', material: 'Сохранённый профиль', widthFence: 100, typeOfCoating: '', price: '150' }
  const filters = { typeOfCoating: ['707'], fenceForm: ['c8'] }
  const wrapper = mount(FenceMaterialTable, { props: {
    modelId: '3', rows: [], selectedRow: saved, loading: false, filters,
    pagination: { page: 1, pageSize: 100, pageCount: 1, totalCount: 0 },
  }, global: { stubs: ['MaterialFilterMenu'] } })

  const names = wrapper.findAllComponents({ name: 'MaterialFilterMenu' }).find(menu => menu.props('label') === 'Наименование')!
  expect(names.props('dataKey')).toBe('material')
  names.vm.$emit('update:modelValue', ['* Первый', '* Второй'])
  const selectedFilters = { ...filters, materials: ['* Первый', '* Второй'] }
  expect(wrapper.emitted('update:filters')?.[0]).toEqual([selectedFilters])
  await wrapper.setProps({ filters: selectedFilters })
  expect(wrapper.find('tbody tr.selected').exists()).toBe(false)
  names.vm.$emit('update:modelValue', [])
  expect(wrapper.emitted('update:filters')?.[1]).toEqual([{ ...filters, materials: [] }])
  await wrapper.setProps({ filters })
  expect(wrapper.get('tbody tr.selected').text()).toContain('Сохранённый профиль')
  expect(wrapper.emitted('select')).toBeUndefined()
})
