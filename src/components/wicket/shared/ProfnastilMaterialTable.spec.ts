import { mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import ProfnastilMaterialTable from './ProfnastilMaterialTable.vue'
import { loadMaterialTable } from './materialTableSort'

it('selects by material ID when display names are identical and preserves the saved row outside filters', async () => {
  const row = { drawingProfile: null, drawingProfileProblem: null, id: 17, name: 'Старое название', profileTypeName: 'Одинаково', material: 'Переименованный профиль', typeOfCoating: 'Покрытие', thickness: 0.45, priceM2: '1250.50', profnastilFormCode: 'c8', profnastilFormTitle: 'Форма С8' }
  const saved = { ...row, id: 21 }
  const wrapper = mount(ProfnastilMaterialTable, { props: {
    modelId: '2', rows: [row], selectedRow: saved, loading: false,
    filters: { materials: [], typeOfCoating: [] },
    pagination: { page: 1, pageSize: 100, pageCount: 1, totalCount: 1 },
  }, global: { stubs: ['MaterialFilterMenu'] } })
  expect(wrapper.findAll('material-filter-menu-stub').map(filter => filter.attributes('label'))).toEqual(['Форма', 'Тип покрытия'])
  expect(wrapper.findAll('tbody tr')).toHaveLength(2)
  expect(wrapper.findAll('thead th').map(cell => cell.text())).toEqual(['Выбор ↕', 'Наименование ↕', 'Форма ↕', 'Тип покрытия ↕', 'Цена за м² ↓'])
  expect(wrapper.text()).not.toContain('Старое название')
  expect(wrapper.findAll('tbody tr').map(row => row.findAll('td')[1]!.text())).toEqual(['Одинаково', 'Одинаково'])
  expect(wrapper.findAll('tbody tr').map(row => row.findAll('td')[2]!.text())).toEqual(['Форма С8', 'Форма С8'])
  expect(wrapper.findAll('tbody tr').map(row => row.findAll('td')[4]!.text().replace(/\s/g, ' '))).toEqual(['1 250,50 ₽', '1 250,50 ₽'])
  await wrapper.findAll('tbody input')[1]!.setValue(true)
  expect(wrapper.emitted('select')?.[0]).toEqual([row])
  const selected = wrapper.findAll('tbody input')[0]!
  await selected.setValue(false)
  expect((selected.element as HTMLInputElement).checked).toBe(true)
  expect(wrapper.emitted('deselect')).toBeUndefined()
})

it('passes model-specific filter URLs and emits coating IDs without using captions', async () => {
  const wrapper = mount(ProfnastilMaterialTable, { props: {
    modelId: '2', rows: [], selectedRow: null, loading: false,
    filters: { materials: [], typeOfCoating: [] },
    pagination: { page: 1, pageSize: 100, pageCount: 1, totalCount: 0 },
  }, global: { stubs: ['MaterialFilterMenu'] } })
  const filters = wrapper.findAllComponents({ name: 'MaterialFilterMenu' })
  expect(filters.map(filter => filter.props('dataKey'))).toEqual(['profnastilForm', 'typeOfCoating'])
  expect(filters[0]!.props('url')).toContain('/type2/')
  filters[1]!.vm.$emit('update:modelValue', ['707', '708'])
  expect(wrapper.emitted('update:filters')?.[0]).toEqual([{ materials: [], typeOfCoating: ['707', '708'] }])
  await wrapper.setProps({ modelId: '1' })
  expect(wrapper.findAllComponents({ name: 'MaterialFilterMenu' })[0]!.props('url')).toContain('/type1/')
})

it('spans all five columns for loading and empty states', async () => {
  const wrapper = mount(ProfnastilMaterialTable, { props: {
    modelId: '1', rows: [], selectedRow: null, loading: true,
    filters: { materials: [], typeOfCoating: [] },
    pagination: { page: 1, pageSize: 100, pageCount: 1, totalCount: 0 },
  }, global: { stubs: ['MaterialFilterMenu'] } })
  expect(wrapper.get('tbody td').attributes('colspan')).toBe('5')
  await wrapper.setProps({ loading: false })
  expect(wrapper.get('tbody td').attributes('colspan')).toBe('5')
})

it('sorts the full filtered catalog before paginating and toggles numeric, text and selection order', async () => {
  const base = { drawingProfile: null, drawingProfileProblem: null, name: '', typeOfCoating: 'Матовый', thickness: 0.45, profnastilFormCode: 'c8', profnastilFormTitle: '8' }
  const low = { ...base, id: 1, material: 'С-8', priceM2: '90' }
  const high = { ...base, id: 2, material: 'С-10', priceM2: '1200' }
  const wrapper = mount(ProfnastilMaterialTable, { props: {
    modelId: '2', rows: [low, high], selectedRow: null, loading: false,
    filters: { materials: [], typeOfCoating: [] },
    pagination: { page: 1, pageSize: 1, pageCount: 2, totalCount: 2 },
  }, global: { stubs: ['MaterialFilterMenu'] } })
  expect(wrapper.findAll('tbody tr')).toHaveLength(1)
  expect(wrapper.get('tbody').text()).toContain('С-10')
  await wrapper.setProps({ pagination: { page: 2, pageSize: 1, pageCount: 2, totalCount: 2 } })
  expect(wrapper.get('tbody').text()).toContain('С-8')
  await wrapper.setProps({ pagination: { page: 1, pageSize: 1, pageCount: 2, totalCount: 2 } })
  await wrapper.get('th[aria-sort="descending"] button').trigger('click')
  expect(wrapper.get('tbody').text()).toContain('С-8')
  await wrapper.get('[data-material-sort="profileTypeName"]').trigger('click')
  expect(wrapper.get('tbody').text()).toContain('С-8')
  await wrapper.setProps({ selectedRow: high })
  await wrapper.get('[data-material-sort="selected"]').trigger('click')
  expect(wrapper.get<HTMLInputElement>('tbody input').element.checked).toBe(true)
})

it('loads every catalog page in order and stops when the filter request becomes obsolete', async () => {
  const fetchPage = vi.fn(async (page: number) => ({
    table: [{ id: page }],
    pagination: { page, pageSize: 1, pageCount: 3, totalCount: 3 },
  }))
  const all = await loadMaterialTable(fetchPage)
  expect(all.table.map(row => row.id)).toEqual([1, 2, 3])
  fetchPage.mockClear()
  await loadMaterialTable(fetchPage, () => false)
  expect(fetchPage.mock.calls).toEqual([[1]])
})

it('matches a substring of the displayed name before paginating and preserves the selection', async () => {
  const saved = { id: 1, material: 'С-8', typeOfCoating: 'Матовый', thickness: 0.45, priceM2: '1200' }
  const match = { ...saved, id: 2, profileTypeName: 'Металлпрофиль — МП-10', priceM2: '1000' }
  const wrapper = mount(ProfnastilMaterialTable, { props: {
    modelId: '1', rows: [saved, match], selectedRow: saved, loading: false,
    filters: { materials: [], typeOfCoating: [] },
    pagination: { page: 1, pageSize: 1, pageCount: 2, totalCount: 2 },
  }, global: { stubs: ['MaterialFilterMenu'] } })

  expect(wrapper.get('tbody').text()).not.toContain('МП-10')
  const search = wrapper.get('input[aria-label="Наименование"]')
  await search.setValue('  ПРОФИЛЬ  ')
  expect(wrapper.get('tbody').text()).toContain('Металлпрофиль — МП-10')
  expect(wrapper.find('tbody tr.selected').exists()).toBe(false)
  expect(wrapper.emitted('page')).toEqual([[1]])
  await search.setValue('нет совпадений')
  expect(wrapper.get('tbody').text()).toContain('Нет данных')
  await search.setValue('')
  expect(wrapper.get('tbody tr.selected').text()).toContain('С-8')
  expect(wrapper.emitted('select')).toBeUndefined()
})
