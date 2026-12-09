import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { expect, it, vi } from 'vitest'
import { createWicketMaterial, deleteProductRow, listProductRows, updateProductRow, type ProductRowSummary } from '../../app/api/productRows'
import { initializeWicketProductRowLockVersion, requireWicketProductRowLockVersion } from '../../app/api/wicketProductRowLockVersion'
import { useCalculation } from '../../composables/useCalculation'
import AdditionalMaterials from './AdditionalMaterials.vue'
import AddMaterialProductRow from '../order/AddMaterialProductRow.vue'
import WicketMaterialsTable from '../order/WicketMaterialsTable.vue'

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
    lockVersion: 1, quantity: 1, dealerTotalPrice: 100, retailTotalPrice: 120,
  } as ProductRowSummary
  const other = { ...material, id: 9, parentProductRowId: 90 }
  const orderTotals = { priceDealer: 1000, priceRetail: 1120 }
  const orderWorkflow = { statusCode: 'draft', availableTransitions: [], canCreateProductRow: true }
  const list = (productRows: ProductRowSummary[]) => ({ productRows, orderTotals, orderWorkflow })
  const changed = { ...material, quantity: 2, dealerTotalPrice: 200, retailTotalPrice: 240, lockVersion: 2 }

  vi.mocked(listProductRows)
    .mockResolvedValueOnce(list([parent, other]))
    .mockResolvedValueOnce(list([parent, material, other]))
    .mockResolvedValueOnce(list([parent, changed, other]))
    .mockResolvedValueOnce(list([parent, other]))
  vi.mocked(createWicketMaterial).mockResolvedValue({ productRows: [material], orderTotals })
  vi.mocked(updateProductRow).mockResolvedValue({ productRow: changed, orderTotals })
  vi.mocked(deleteProductRow).mockResolvedValue({ productRow: changed, orderTotals })

  const wrapper = mount(AdditionalMaterials, { global: { stubs: {
    AddMaterialProductRow: true,
    WicketMaterialsTable: true,
    B24Button: { props: ['label'], emits: ['click'], template: '<button @click="$emit(\'click\')">{{ label }}</button>' },
  } } })
  await flushPromises()
  const table = wrapper.getComponent(WicketMaterialsTable)
  expect(table.props('materials')).toEqual([])
  await wrapper.findAll('button').find(button => button.text() === 'Добавить материал')!.trigger('click')
  wrapper.getComponent(AddMaterialProductRow).vm.$emit('submit', {
    materialItemId: 15, quantity: 1, installationRole: null, customerOwned: false, parameters: [],
  })
  await flushPromises()
  expect(createWicketMaterial).toHaveBeenCalledWith(expect.objectContaining({
    orderId: 42, productRowId: 7, lockVersion: 3, materialItemId: 15,
  }))
  expect(table.props('materials')).toEqual([{ productRow: material, disabled: false }])
  expect(wrapper.text()).toContain('Сумма дополнительных материалов')
  expect(wrapper.text()).toContain('100,00 ₽')
  expect(wrapper.text()).toContain('120,00 ₽')
  expect(wrapper.text()).not.toContain('1 120,00')
  table.vm.$emit('updateQuantity', material, 2)
  await flushPromises()
  expect(updateProductRow).toHaveBeenCalledWith({ orderId: 42, productRowId: 8, lockVersion: 1, quantity: 2 })
  expect(wrapper.text()).toContain('240,00 ₽')
  table.vm.$emit('delete', changed)
  await flushPromises()
  expect(deleteProductRow).toHaveBeenCalledWith({ orderId: 42, productRowId: 8, lockVersion: 2 })
  expect(requireWicketProductRowLockVersion(context)).toBe(6)
  expect(table.props('materials')).toEqual([])
  const calculationTarget = document.createElement('div')
  document.body.append(calculationTarget)
  await wrapper.setProps({ calculationTarget })
  expect(wrapper.findAll('button').some(button => button.text() === 'Далее')).toBe(false)
  expect(calculationTarget.textContent).toContain('К расчёту')
  calculationTarget.querySelector('button')!.click()
  expect(wrapper.emitted('next')).toHaveLength(1)
  await wrapper.setProps({ calculationTarget: null })
  expect(wrapper.findAll('button').some(button => button.text() === 'К расчёту')).toBe(true)
  calculationTarget.remove()
  wrapper.unmount()
})
