import { beforeEach, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import Component from './T6ZhalyuziFacade.vue'
import { useCalculation } from '../../../composables/useCalculation'
import { getLouverCatalog, getLouverLayout, saveWicketData } from '../../../app/api/wicket'
vi.mock('../../../app/api/wicket', async original => ({ ...(await original<typeof import('../../../app/api/wicket')>()), getLouverCatalog: vi.fn(), getLouverLayout: vi.fn(), saveWicketData: vi.fn(), recalculate: vi.fn() }))
const material = { id: 71, louverTypeId: 8, material: 'Ламель', marking: 'P', manufacturerId: 9, manufacturerName: 'Производитель', louverFormId: 4, formName: 'Форма', layoutCode: 'planken' as const, installationStep: 90, price: 200, typeOfCoatingId: 2, typeOfCoating: 'Покрытие', colors: [{ id: 11, name: 'Цвет' }] }
const option = { lamellaLength: 780, lamellaCount: 17, bottomGap: 2, topGap: 0, gap: 12.345, extraTopLamella: false, note: '', notRecommended: false }
beforeEach(() => {
 setActivePinia(createPinia()); vi.clearAllMocks()
 const calc = useCalculation(); calc.orderId.value = 1; calc.productRowId.value = 6; calc.modelId.value = '6'
 vi.mocked(getLouverCatalog).mockResolvedValue({ materials: [material] })
 vi.mocked(getLouverLayout).mockResolvedValue({ options: [option], selectedCount: 17 })
 vi.mocked(saveWicketData).mockResolvedValue({} as never)
})
const mountForm = () => mount(Component, { global: { stubs: {
 B24Button: { props: ['label', 'disabled'], template: '<button :disabled="disabled">{{ label }}<slot /></button>' },
 LouverMaterialTable: { props: ['rows'], emits: ['select'], template: '<div><slot name="appearance" /><button data-test="choose-material" @click="$emit(\'select\', rows[0])">Материал</button></div>' },
 ColorSelectMenu: { props: ['modelValue', 'items'], emits: ['update:modelValue'], template: '<button data-test="choose-color" @click="$emit(\'update:modelValue\', items[0].id)">Цвет</button>' },
} } })
it('selects a table material then a palette color without showing layout controls', async () => {
 const wrapper = mountForm(); await flushPromises()
 expect(wrapper.find('[data-test="choose-material"]').exists()).toBe(true)
 expect(wrapper.find('[data-test="choose-color"]').exists()).toBe(false)
 expect(wrapper.find('[data-test="layout"]').exists()).toBe(false)
 expect(wrapper.find('[data-test="bottom-gap"]').exists()).toBe(false)
 await wrapper.get('[data-test="choose-material"]').trigger('click'); await flushPromises()
 expect(wrapper.html().indexOf('data-test="choose-color"')).toBeLessThan(wrapper.html().indexOf('data-test="choose-material"'))
 await wrapper.get('[data-test="choose-color"]').trigger('click'); await flushPromises()
 expect(saveWicketData).not.toHaveBeenCalled()
 await wrapper.get('[data-test="next"]').trigger('click'); await flushPromises()
 expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ idFacade: 71, colorFacadeId: 11 }))
 expect(wrapper.emitted('next')).toHaveLength(1)
 wrapper.unmount()
})
