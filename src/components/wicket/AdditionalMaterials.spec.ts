import { nextTick } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { expect, it, vi } from 'vitest'
import { createWicketMaterial, deleteProductRow, listProductRows, updateProductRow, type ProductRowSummary } from '../../app/api/productRows'
import { initializeWicketProductRowLockVersion, requireWicketProductRowLockVersion } from '../../app/api/wicketProductRowLockVersion'
import { useCalculation } from '../../composables/useCalculation'
import AdditionalMaterials from './AdditionalMaterials.vue'
import AddMaterialProductRow from '../order/AddMaterialProductRow.vue'
import WicketMaterialsTable from '../order/WicketMaterialsTable.vue'
import ProductRowActionsMenu from '../order/ProductRowActionsMenu.vue'


vi.mock('../../app/api/productRows', () => ({
  createWicketMaterial: vi.fn(),
  deleteProductRow: vi.fn(),
  listProductRows: vi.fn(),
  updateProductRow: vi.fn(),
}))

it('adds, updates and removes materials of the current wicket using the order rows', async () => {
  setActivePinia(createPinia())
  const calc = useCalculation()
  calc.orderId.value = 42
  calc.productRowId.value = 7
  calc.modelId.value = '4'
  const context = calc.getCurrentProductRowContext()
  initializeWicketProductRowLockVersion(context, 3)

  const parent = {
    id: 7, name: 'Калитка', isActual: false, status: { code: 'draft' },
    dealerTotalPrice: 900, retailTotalPrice: 1000, allowedActions: ['product_row.edit_configuration'],
  } as ProductRowSummary
  const material = {
    ...parent, id: 8, isActual: true, name: 'Петля', parentProductRowId: 7, relationRole: 'wicket_material',
    allowedActions: ['product_row.change_quantity', 'product_row.delete'],
    lockVersion: 1, quantity: 1, article: 'hinge-16', materialTypeId: 12, materialTypeName: 'Комплектующие',
    finalDealerUnitPrice: 100, finalRetailUnitPrice: 120, dealerTotalPrice: 100, retailTotalPrice: 120,
  } as ProductRowSummary
  const other = { ...material, id: 9, parentProductRowId: 90 }
  const orderTotals = { priceDealer: 1000, priceRetail: 1120 }
  const orderWorkflow = { statusCode: 'draft', availableTransitions: [], canCreateProductRow: true }
  const list = (productRows: ProductRowSummary[]) => ({ productRows, orderTotals, orderWorkflow })
  const changed = { ...material, quantity: 2, dealerTotalPrice: 200, retailTotalPrice: 240, lockVersion: 2 }

  vi.mocked(listProductRows)
    .mockResolvedValueOnce(list([parent, other]))
    .mockResolvedValueOnce(list([parent, other]))
    .mockResolvedValueOnce(list([parent, material, other]))
    .mockResolvedValueOnce(list([parent, changed, other]))
    .mockResolvedValueOnce(list([parent, other]))
  vi.mocked(createWicketMaterial).mockResolvedValue({ productRows: [material], orderTotals })
  vi.mocked(updateProductRow).mockResolvedValue({ productRow: changed, orderTotals })
  vi.mocked(deleteProductRow).mockResolvedValue({ productRow: changed, orderTotals })

  sessionStorage.clear()
  const mountMaterials = () => mount(AdditionalMaterials, { global: { stubs: {
    AddMaterialProductRow: true,
    End: true,
    B24Button: { props: ['label'], emits: ['click'], template: '<button @click="$emit(\'click\')">{{ label }}</button>' },
  } } })
  let wrapper = mountMaterials()
  await flushPromises()
  let table = wrapper.getComponent(WicketMaterialsTable)
  expect(table.props('materials')).toEqual([])
  expect(table.get('table thead').text()).toContain('Материал')
  expect(table.get('table tbody').text()).toContain('Материалы ещё не добавлены.')
  expect(table.find('[data-product-row]').exists()).toBe(false)
  await wrapper.findAll('button').find(button => button.text() === 'Добавить материал')!.trigger('click')
  expect(table.get('tbody tr:first-child').findComponent(AddMaterialProductRow).exists()).toBe(true)
  wrapper.getComponent(AddMaterialProductRow).vm.$emit('submit', {
    materialItemId: 15, quantity: 1, installationRole: null, customerOwned: false, parameters: [], materialNote: 'Установить со двора',
  }, 'Петля')
  await flushPromises()
  expect(wrapper.get('[aria-label="Изменения материалов к расчёту"]').text()).toContain('Добавить Петля')
  expect(createWicketMaterial).not.toHaveBeenCalled()
  expect(wrapper.vm.validateBeforeLeave('back')).toBe(true)
  expect(wrapper.vm.validateBeforeLeave('forward')).toBe(false)
  wrapper.unmount()
  wrapper = mountMaterials()
  await flushPromises()
  table = wrapper.getComponent(WicketMaterialsTable)
  expect(wrapper.get('[aria-label="Изменения материалов к расчёту"]').text()).toContain('Добавить Петля')
  expect(createWicketMaterial).not.toHaveBeenCalled()
  expect(await wrapper.vm.confirmForCalculation()).toBe(true)
  expect(wrapper.find('[aria-label="Изменения материалов к расчёту"]').exists()).toBe(false)
  expect(createWicketMaterial).toHaveBeenCalledWith(expect.objectContaining({
    orderId: 42, productRowId: 7, lockVersion: 3, materialItemId: 15, materialNote: 'Установить со двора',
  }))
  expect(table.props('materials')).toEqual([{ productRow: material, disabled: false }])
  expect(wrapper.text()).toContain('Сумма дополнительных материалов')
  expect(table.props('presentation')).toBe('wizard')
  expect(table.get('table').classes()).toContain('catalog-table')
  const row = table.get('tbody tr')
  expect(row.get('th').text()).toBe('Петля')
  expect(row.findAll('td')[0]!.text()).toBe('Комплектующие')
  const search = table.get('input[type="search"]')
  await search.setValue('другое')
  expect(table.text()).toContain('Материалы не найдены')
  await search.setValue('  КОМПЛЕКТ  ')
  expect(table.text()).toContain('Материалы не найдены')
  await search.setValue('ПЕТ')
  const typeFilter = table.getComponent({ name: 'MaterialFilterMenu' })
  expect(typeFilter.props('options')).toEqual([{ id: '12', name: 'Комплектующие' }])
  typeFilter.vm.$emit('update:modelValue', ['12'])
  await nextTick()
  expect(table.get('tbody tr th').text()).toBe('Петля')
  await search.setValue('другое')
  expect(table.text()).toContain('Материалы не найдены')
  await search.setValue('ПЕТ')
  expect(table.findAll('tbody tr')).toHaveLength(1)
  await table.get('[data-material-sort="name"]').trigger('click')
  expect(table.get('th[aria-sort="ascending"]').text()).toContain('Материал')
  expect(row.findAll('td').slice(2, 4).map(cell => cell.text())).toEqual(['120,00 ₽', '120,00 ₽'])
  expect(wrapper.text()).not.toContain('100,00 ₽')
  expect(wrapper.text()).toContain('120,00 ₽')
  expect(wrapper.text()).not.toContain('1 120,00')
  table.getComponent(ProductRowActionsMenu).vm.$emit('edit')
  await nextTick()
  const formCell = table.get('tbody tr[data-product-row="8"] > td[colspan="6"]')
  expect(formCell.get('form').text()).toContain('Петля')
  await formCell.get('input[type="number"]').setValue(3)
  await formCell.findAll('button').find(button => button.text() === 'Отмена')!.trigger('click')
  expect(updateProductRow).not.toHaveBeenCalled()

  table.getComponent(ProductRowActionsMenu).vm.$emit('edit')
  await nextTick()
  const form = table.get('tbody tr[data-product-row="8"] form')
  expect(form.get<HTMLInputElement>('input[type="number"]').element.value).toBe('1')
  await form.get('input[type="number"]').setValue(2)
  await form.get('textarea').setValue('Смазать перед монтажом')
  await form.trigger('submit')
  await flushPromises()
  expect(updateProductRow).not.toHaveBeenCalled()
  expect(await wrapper.vm.confirmForCalculation()).toBe(true)
  expect(updateProductRow).toHaveBeenCalledWith({ orderId: 42, productRowId: 8, lockVersion: 1, quantity: 2, materialNote: 'Смазать перед монтажом' })
  expect(wrapper.text()).toContain('240,00 ₽')
  table.vm.$emit('delete', changed)
  await flushPromises()
  expect(deleteProductRow).not.toHaveBeenCalled()
  expect(await wrapper.vm.confirmForCalculation()).toBe(true)
  expect(deleteProductRow).toHaveBeenCalledWith({ orderId: 42, productRowId: 8, lockVersion: 2 })
  expect(requireWicketProductRowLockVersion(context)).toBe(6)
  expect(table.props('materials')).toEqual([])
  expect(wrapper.findAll('button').some(button => button.text() === 'Далее')).toBe(false)
  wrapper.unmount()
})

it('retries only unacknowledged material additions before calculation', async () => {
  vi.clearAllMocks()
  sessionStorage.clear()
  setActivePinia(createPinia())
  const calc = useCalculation()
  calc.orderId.value = 49
  calc.productRowId.value = 72
  calc.modelId.value = '4'
  const context = calc.getCurrentProductRowContext()
  initializeWicketProductRowLockVersion(context, 1)
  const parent = { id: 72, allowedActions: ['product_row.edit_configuration'] } as ProductRowSummary
  const orderTotals = { priceDealer: 0, priceRetail: 0 }
  vi.mocked(listProductRows).mockResolvedValue({
    productRows: [parent], orderTotals,
    orderWorkflow: { statusCode: 'draft', availableTransitions: [], canCreateProductRow: true },
  })
  const acknowledgement = { productRows: [], orderTotals }
  vi.mocked(createWicketMaterial)
    .mockResolvedValueOnce(acknowledgement)
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(acknowledgement)
  const wrapper = mount(AdditionalMaterials, { global: { stubs: {
    AddMaterialProductRow: true,
    B24Button: { props: ['label'], emits: ['click'], template: '<button @click="$emit(\'click\')">{{ label }}</button>' },
  } } })
  await flushPromises()
  for (const [materialItemId, name] of [[15, 'Петля'], [16, 'Ручка']] as const) {
    await wrapper.findAll('button').find(button => button.text() === 'Добавить материал')!.trigger('click')
    wrapper.getComponent(AddMaterialProductRow).vm.$emit('submit', {
      materialItemId, quantity: 1, installationRole: null, customerOwned: false, parameters: [],
    }, name)
    await nextTick()
  }
  expect(createWicketMaterial).not.toHaveBeenCalled()
  expect(await wrapper.vm.confirmForCalculation()).toBe(false)
  const drafts = wrapper.get('[aria-label="Изменения материалов к расчёту"]')
  expect(drafts.text()).not.toContain('Петля')
  expect(drafts.text()).toContain('Ручка')
  expect(await wrapper.vm.confirmForCalculation()).toBe(true)
  const requests = vi.mocked(createWicketMaterial).mock.calls.map(([payload]) => payload)
  expect(requests.map(request => request.materialItemId)).toEqual([15, 16, 16])
  expect(requests.map(request => request.lockVersion)).toEqual([1, 2, 2])
  expect(requests[1]!.idempotencyKey).toBe(requests[2]!.idempotencyKey)
  expect(requireWicketProductRowLockVersion(context)).toBe(3)
  wrapper.unmount()
})
