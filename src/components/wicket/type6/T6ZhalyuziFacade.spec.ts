import { beforeEach, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { defineComponent, h } from 'vue'
import { provideWicketDrawingPreview, useWicketDrawingCalculation } from '../drawing/wicketDrawingPreview'
import Component from './T6ZhalyuziStep.vue'
import { useCalculation } from '../../../composables/useCalculation'
import { getLouverCatalog, getLouverLayout, saveWicketData, recalculate } from '../../../app/api/wicket'
vi.mock('../../../app/api/wicket', async original => ({ ...(await original<typeof import('../../../app/api/wicket')>()), getLouverCatalog: vi.fn(), getLouverLayout: vi.fn(), saveWicketData: vi.fn(), recalculate: vi.fn() }))
const material = { id: 71, louverTypeId: 8, material: 'Ламель', marking: 'P', manufacturerId: 9, manufacturerName: 'Производитель', louverFormId: 4, formName: 'Форма', layoutCode: 'planken' as const, installationStep: 90, price: 200, typeOfCoatingId: 2, typeOfCoating: 'Покрытие', colors: [{ id: 11, name: 'Цвет' }] }
const option = { lamellaLength: 780, lamellaCount: 17, bottomGap: 2, topGap: 0, gap: 12.345, extraTopLamella: false, note: '', notRecommended: false }
beforeEach(() => {
 sessionStorage.clear()
 setActivePinia(createPinia()); vi.clearAllMocks()
 const calc = useCalculation(); calc.orderId.value = 1; calc.productRowId.value = 6; calc.modelId.value = '6'
 vi.mocked(getLouverCatalog).mockResolvedValue({ materials: [material] })
 vi.mocked(getLouverLayout).mockResolvedValue({ options: [option], selectedCount: 17 })
 vi.mocked(saveWicketData).mockResolvedValue({} as never)
})
const stubs = {
 B24Button: { props: ['label', 'disabled'], template: '<button :disabled="disabled">{{ label }}<slot /></button>' },
 LouverMaterialTable: { props: ['rows'], emits: ['select'], template: '<div><slot name="appearance" /><button data-test="choose-material" @click="$emit(\'select\', rows[0])">Материал</button></div>' },
 ColorSelectMenu: { props: ['modelValue', 'items'], emits: ['update:modelValue'], template: '<button data-test="choose-color" @click="$emit(\'update:modelValue\', items[0].id)">Цвет</button>' },
}
const mountForm = (stage: 'material' | 'layout' = 'material') => mount(Component, { props: { stage }, global: { stubs } })
const next = async (wrapper: ReturnType<typeof mountForm>): Promise<void> => {
 await wrapper.get('[data-test="next"]').trigger('click')
 await flushPromises()
}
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
 await next(wrapper)
 expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ idFacade: 71, colorFacadeId: 11 }))
 expect(wrapper.emitted('next')).toHaveLength(1)
 wrapper.unmount()
})

function savedSelection(): void {
 const calc = useCalculation(); calc.idFacade.value = 71; calc.colorFacadeId.value = 11
 calc.louverBottomGap.value = 7; calc.louverTopGap.value = 3; calc.louverLamellaCount.value = 17
}
it('restores layout on its own page without a material or color chooser', async () => {
 savedSelection()
 const wrapper = mountForm('layout'); await flushPromises()
 expect(wrapper.find('[data-test="choose-material"]').exists()).toBe(false)
 expect(wrapper.find('[data-test="choose-color"]').exists()).toBe(false)
 expect(wrapper.get('[data-test="bottom-gap"]').element).toHaveProperty('value', '7')
 expect(getLouverLayout).toHaveBeenCalledWith(expect.objectContaining({ louverBottomGap: 7, louverTopGap: 3 }))
 expect(saveWicketData).not.toHaveBeenCalled()
 expect(wrapper.text()).not.toContain('Применить раскладку')
 await wrapper.get('[data-test="next"]').trigger('click'); await flushPromises()
 expect(wrapper.emitted('next')).toHaveLength(1)
 wrapper.unmount()
})
it('displays fractional planken values in whole millimeters and rejects a new fractional offset', async () => {
 savedSelection()
 useCalculation().louverTopGap.value = 3.6
 const wrapper = mountForm('layout'); await flushPromises()
 expect(wrapper.get('[data-test="top-gap"]').element).toHaveProperty('value', '4')
 expect(wrapper.get('[data-test="layout"]').text()).toContain('зазор 12 мм')
 expect(getLouverLayout).toHaveBeenLastCalledWith(expect.objectContaining({ louverTopGap: 3.6 }))
 vi.mocked(getLouverLayout).mockClear()
 await wrapper.get('[data-test="bottom-gap"]').setValue('7.4'); await flushPromises()
 expect(getLouverLayout).not.toHaveBeenCalled()
 expect(await wrapper.vm.validateBeforeLeave()).toBe(false)
 wrapper.unmount()
})

it('preserves fractional values from a house proposal and rejects a new fractional edge step', async () => {
 savedSelection()
 vi.mocked(getLouverCatalog).mockResolvedValue({ materials: [{ ...material, layoutCode: 'house', minInstallationStep: 65 }] })
 const proposed = { ...option, houseOptionCode: 'edge_top', topGap: 5.48, edgeStep: 70.53, edgeStepSide: 'top' as const }
 vi.mocked(getLouverLayout).mockResolvedValue({ options: [proposed], selectedCount: 17 })
 const wrapper = mountForm('layout'); await flushPromises()
 expect(wrapper.get('[data-test="house-proposals"]').text()).toContain('Крайний шаг сверху71 мм')
 await wrapper.get('[data-test="accept-edge_top"]').trigger('click'); await flushPromises()
 expect(wrapper.get('[data-test="edge-step"]').element).toHaveProperty('value', '71')
 await next(wrapper)
 expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ louverHouseOptionCode: 'edge_top', louverTopGap: 5.48 }))
 expect(useCalculation().louverTopGap.value).toBe(5.48)
 vi.mocked(getLouverLayout).mockClear()
 await wrapper.get('[data-test="edge-step"]').setValue('72.4'); await flushPromises()
 expect(getLouverLayout).not.toHaveBeenCalled()
 expect(wrapper.get('[data-test="edge-step"]').attributes('aria-invalid')).toBe('true')
 wrapper.unmount()
})

it('saves a new count after geometry invalidated the old layout when advancing', async () => {
 savedSelection(); useCalculation().louverLamellaCount.value = null
 const wrapper = mountForm('layout'); await flushPromises()
 expect(wrapper.get('[data-test="next"]').attributes('disabled')).toBeUndefined()
 await wrapper.get('[data-test="next"]').trigger('click'); await flushPromises()
 expect(saveWicketData).toHaveBeenCalledWith(expect.objectContaining({ louverLamellaCount: 17 }))
 expect(wrapper.emitted('next')).toHaveLength(1)
 wrapper.unmount()
})
it('recalculates offsets, warns about a large gap and saves a reduced count', async () => {
 savedSelection()
 vi.mocked(getLouverLayout).mockResolvedValue({ options: [option, { ...option, lamellaCount: 16, gap: 33, notRecommended: true }], selectedCount: 17 })
 const wrapper = mountForm('layout'); await flushPromises()
 await wrapper.get('[data-test="layout"]').setValue('16'); await flushPromises()
 expect(wrapper.text()).toContain('не рекомендуется')
 expect(saveWicketData).not.toHaveBeenCalled()
 await next(wrapper)
 expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ louverLamellaCount: 16 }))
 await wrapper.get('[data-test="bottom-gap"]').setValue('9'); await flushPromises()
 await next(wrapper)
 expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ louverBottomGap: 9, louverLamellaCount: 17 }))
 wrapper.unmount()
})
it('shows backend validation errors and can retry failed saves', async () => {
 savedSelection()
 const wrapper = mountForm('layout'); await flushPromises()
 vi.mocked(saveWicketData).mockRejectedValueOnce({ response: { data: { errors: { idFacade: ['Нет подходящей планки'] } } } })
 await wrapper.get('[data-test="bottom-gap"]').setValue('8'); await flushPromises()
 await next(wrapper)
 expect(wrapper.text()).toContain('Нет подходящей планки')
 expect(wrapper.get('[data-test="next"]').attributes('disabled')).toBeDefined()
 await wrapper.get('[data-test="retry-save"]').trigger('click'); await flushPromises()
 expect(wrapper.find('[role="alert"]').exists()).toBe(false)
 expect(wrapper.get('[data-test="next"]').attributes('disabled')).toBeUndefined()
 expect(wrapper.emitted('next')).toHaveLength(1)
 wrapper.unmount()
})
it('does not offer mutable offsets for classic profiles regardless of display names', async () => {
 savedSelection()
 vi.mocked(getLouverCatalog).mockResolvedValue({ materials: [{ ...material, layoutCode: 'classic', formName: 'Планкен' }] })
 vi.mocked(getLouverLayout).mockResolvedValue({ options: [{ ...option, gap: -25 }], selectedCount: 17 })
 const wrapper = mountForm('layout'); await flushPromises()
 expect(wrapper.find('[data-test="bottom-gap"]').exists()).toBe(false)
 expect(wrapper.text()).toContain('Нижний зазор 2 мм')
 expect(wrapper.text()).toContain('шаг 90 мм')
 expect(wrapper.text()).not.toContain('нахлёст')
 wrapper.unmount()
})
it('ignores a deferred catalog after navigating to another product row', async () => {
 let resolve!: (value: { materials: typeof material[] }) => void
 vi.mocked(getLouverCatalog).mockImplementationOnce(() => new Promise(done => { resolve = done }))
 const wrapper = mountForm(); useCalculation().productRowId.value = 99
 resolve({ materials: [material] }); await flushPromises()
 expect(wrapper.find('[data-test="choose-color"]').exists()).toBe(false)
 expect(getLouverLayout).not.toHaveBeenCalled()
 expect(saveWicketData).not.toHaveBeenCalled()
 wrapper.unmount()
})
it('keeps historical selection read-only without rewriting it', async () => {
 savedSelection(); useCalculation().louverMaterialIsLegacy.value = true
 vi.mocked(getLouverCatalog).mockResolvedValue({ materials: [] })
 const wrapper = mountForm(); await flushPromises()
 expect(wrapper.text()).toContain('Исторический выбор сохранён')
 expect(saveWicketData).not.toHaveBeenCalled()
 expect(wrapper.get('[data-test="next"]').attributes('disabled')).toBeUndefined()
 wrapper.unmount()
})

it('allows Back with an incomplete selection while keeping forward navigation blocked', async () => {
 const wrapper = mountForm(); await flushPromises()
 const back = wrapper.findAll('button').find(button => button.text() === 'Назад')!
 await back.trigger('click')
 expect(wrapper.emitted('back')).toHaveLength(1)
 expect(await wrapper.vm.validateBeforeLeave()).toBe(true)
 expect(await wrapper.vm.validateBeforeLeave()).toBe(false)
 wrapper.unmount()
})
it('does not apply deferred prices after switching the product context', async () => {
 savedSelection(); useCalculation().priceRetail.value = '100'
 let finish!: (value: { priceDealer: string; priceRetail: string }) => void
 vi.mocked(recalculate).mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
 const wrapper = mountForm('layout'); await flushPromises()
 await wrapper.get('[data-test="bottom-gap"]').setValue('8'); await flushPromises()
 await next(wrapper)
 useCalculation().productRowId.value = 99
 useCalculation().priceRetail.value = '900'
 finish({ priceDealer: '200', priceRetail: '300' }); await flushPromises()
 expect(useCalculation().priceRetail.value).toBe('900')
 wrapper.unmount()
})

it('saves house material as pending without requesting or accepting a layout', async () => {
 vi.mocked(getLouverCatalog).mockResolvedValue({ materials: [{ ...material, layoutCode: 'house' }] })
 const wrapper = mountForm(); await flushPromises()
 await wrapper.get('[data-test="choose-material"]').trigger('click'); await flushPromises()
 await wrapper.get('[data-test="choose-color"]').trigger('click'); await flushPromises()
 expect(getLouverLayout).not.toHaveBeenCalled()
 expect(saveWicketData).not.toHaveBeenCalled()
 await next(wrapper)
 expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ louverHouseOptionCode: null, louverLamellaCount: null, louverBottomGap: 2, louverTopGap: 0 }))
 expect(wrapper.emitted('next')).toHaveLength(1)
 wrapper.unmount()
})
it('requires explicit agreement and distinguishes equal-count house proposals by code', async () => {
 savedSelection(); useCalculation().louverLamellaCount.value = null
 vi.mocked(getLouverCatalog).mockResolvedValue({ materials: [{ ...material, layoutCode: 'house' }] })
 vi.mocked(getLouverLayout).mockResolvedValue({ options: [{ ...option, houseOptionCode: 'edge_bottom', edgeStep: 70, edgeStepSide: 'bottom' }, { ...option, houseOptionCode: 'edge_top', edgeStep: 70, edgeStepSide: 'top' }], selectedCount: 17 })
 const wrapper = mountForm('layout'); await flushPromises()
 expect(saveWicketData).not.toHaveBeenCalled()
 expect(await wrapper.vm.validateBeforeLeave()).toBe(false)
 const proposals = wrapper.get('[data-test="house-proposals"]')
 expect(proposals.classes()).toContain('sm:grid-cols-2')
 const [bottomProposal, topProposal] = proposals.findAll('[data-test="house-proposal"]')
 const labels = (card: typeof bottomProposal) => card.findAll('dt').map(label => label.text())
 expect(labels(bottomProposal)).toEqual(['Количество ламелей', 'Верхний отступ', 'Шаг между ламелями', 'Крайний шаг снизу', 'Нижний отступ'])
 expect(labels(topProposal)).toEqual(['Количество ламелей', 'Верхний отступ', 'Крайний шаг сверху', 'Шаг между ламелями', 'Нижний отступ'])
 await wrapper.get('[data-test="accept-edge_top"]').trigger('click'); await flushPromises()
 expect(saveWicketData).not.toHaveBeenCalled()
 await next(wrapper)
 expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ louverHouseOptionCode: 'edge_top', louverLamellaCount: 17 }))
 expect(await wrapper.vm.validateBeforeLeave()).toBe(true)
 expect(useCalculation().louverHouseOptionCode.value).toBe('edge_top')
 wrapper.unmount()
})

it('shows the chosen house layout in the drawing before saving the step', async () => {
 savedSelection()
 const calc = useCalculation()
 vi.mocked(getLouverCatalog).mockResolvedValue({ materials: [{ ...material, layoutCode: 'house' }] })
 vi.mocked(getLouverLayout).mockResolvedValue({
  options: [{ ...option, houseOptionCode: 'edge_top', edgeStep: 70, edgeStepSide: 'top' }],
  selectedCount: 17,
 })
 const Drawing = defineComponent({
  setup() {
   const drawing = useWicketDrawingCalculation()
   return () => h('output', drawing.louverDrawingPreview.value?.code ?? '')
  },
 })
 const wrapper = mount(defineComponent({
  setup() {
   provideWicketDrawingPreview()
   return () => [h(Component, { stage: 'layout' }), h(Drawing)]
  },
 }), { global: { stubs } })
 await flushPromises()
 expect(wrapper.get('output').text()).toBe('')
 await wrapper.get('[data-test="accept-edge_top"]').trigger('click')
 expect(wrapper.get('output').text()).toBe('edge_top')
 expect(calc.louverHouseOptionCode.value).toBeNull()
 expect(calc.louverDrawingPreview.value).toBeNull()
 expect(saveWicketData).not.toHaveBeenCalled()
 expect(recalculate).not.toHaveBeenCalled()
 wrapper.unmount()
})

it('offers explicit recovery for an impossible house layout without mutating selection', async () => {
 savedSelection()
 vi.mocked(getLouverCatalog).mockResolvedValue({ materials: [{ ...material, layoutCode: 'house' }] })
 vi.mocked(getLouverLayout).mockResolvedValue({ options: [], selectedCount: null })
 const wrapper = mountForm('layout'); await flushPromises()
 expect(wrapper.emitted('recover')).toBeUndefined()
 await wrapper.get('[data-test="recover-size"]').trigger('click')
 expect(wrapper.emitted('recover')).toEqual([['size']])
 expect(await wrapper.vm.validateBeforeLeave()).toBe(true)
 expect(await wrapper.vm.validateBeforeLeave()).toBe(false)
 expect(saveWicketData).not.toHaveBeenCalled()
 expect(useCalculation().louverLamellaCount.value).toBe(17)
 wrapper.unmount()
})

it('restores an accepted house top offset above the planken limit', async () => {
 savedSelection(); useCalculation().louverTopGap.value = 35; useCalculation().louverBottomGap.value = 2; useCalculation().louverHouseOptionCode.value = 'top_gap'
 vi.mocked(getLouverCatalog).mockResolvedValue({ materials: [{ ...material, layoutCode: 'house' }] })
 vi.mocked(getLouverLayout).mockResolvedValue({ options: [{ ...option, houseOptionCode: 'top_gap', bottomGap: 2, topGap: 35 }], selectedCount: 17 })
 const wrapper = mountForm('layout'); await flushPromises()
 expect(getLouverLayout).toHaveBeenCalled()
 expect(wrapper.get('[data-test="next"]').attributes('disabled')).toBeUndefined()
 expect(saveWicketData).not.toHaveBeenCalled()
 wrapper.unmount()
})
it('retries a failed pending house material save without requiring a layout', async () => {
 vi.mocked(getLouverCatalog).mockResolvedValue({ materials: [{ ...material, layoutCode: 'house' }] })
 vi.mocked(saveWicketData).mockRejectedValueOnce(new Error('Сеть недоступна'))
 const wrapper = mountForm(); await flushPromises()
 await wrapper.get('[data-test="choose-material"]').trigger('click'); await flushPromises()
 await wrapper.get('[data-test="choose-color"]').trigger('click'); await flushPromises()
 expect(saveWicketData).not.toHaveBeenCalled()
 await next(wrapper)
 expect(wrapper.emitted('next')).toBeUndefined()
 await wrapper.get('[data-test="retry-save"]').trigger('click'); await flushPromises()
 expect(wrapper.get('[data-test="next"]').attributes('disabled')).toBeUndefined()
 wrapper.unmount()
})

it('does not treat a failed house preview as an impossible layout and can retry', async () => {
 savedSelection()
 vi.mocked(getLouverCatalog).mockResolvedValue({ materials: [{ ...material, layoutCode: 'house' }] })
 vi.mocked(getLouverLayout).mockRejectedValueOnce(new Error('Сеть недоступна'))
 const wrapper = mountForm('layout'); await flushPromises()
 expect(wrapper.find('[data-test="recover-size"]').exists()).toBe(false)
 expect(wrapper.vm.canRecoverLouverLayout()).toBe(false)
 vi.mocked(getLouverLayout).mockResolvedValue({ options: [], selectedCount: null })
 await wrapper.get('[data-test="retry-preview"]').trigger('click'); await flushPromises()
 expect(wrapper.find('[data-test="recover-size"]').exists()).toBe(true)
 expect(saveWicketData).not.toHaveBeenCalled()
 wrapper.unmount()
})
it('shows the selected material range for either extreme step before and after invalid input', async () => {
 savedSelection()
 vi.mocked(getLouverCatalog).mockResolvedValue({
  materials: [{ ...material, layoutCode: 'house', minInstallationStep: 80, installationStep: 110, topProfileHeight: 40 }],
 })
 vi.mocked(getLouverLayout).mockResolvedValue({ options: [], selectedCount: null })
 const wrapper = mountForm('layout')
 await flushPromises()
 const range = () => wrapper.get('#louver-edge-step-range')
 expect(range().text()).toBe('Допустимый диапазон: 80–110 мм')
 expect(range().attributes('role')).toBeUndefined()
 expect(wrapper.get('[data-test="edge-step"]').attributes('aria-describedby')).toBe('louver-edge-step-range')

 await wrapper.get('[data-test="edge-step"]').setValue('60')
 expect(range().attributes('role')).toBe('alert')
 expect(range().text()).toBe('Допустимый диапазон: 80–110 мм')
 await wrapper.get('[data-test="edge-side"]').setValue('top')
 expect(range().attributes('role')).toBe('alert')
 expect(range().text()).toBe('Допустимый диапазон: 80–110 мм')
 wrapper.unmount()
})

it('previews a manual draft without saving and validates it on forward navigation', async () => {
 savedSelection()
 vi.mocked(getLouverCatalog).mockResolvedValue({ materials: [{ ...material, layoutCode: 'house', minInstallationStep: 60, topProfileHeight: 40 }] })
 vi.mocked(getLouverLayout).mockResolvedValue({ options: [{ ...option, houseOptionCode: 'top_gap' }], selectedCount: null })
 const wrapper = mountForm('layout'); await flushPromises()
 const fieldOrder = () => wrapper.get('[data-test="manual-fields"]').findAll('input, select').map(field => field.attributes('data-test'))
 const lamellaCount = wrapper.get<HTMLInputElement>('[data-test="lamella-count"]')
 expect(lamellaCount.element.readOnly).toBe(true)
 expect(lamellaCount.element.value).toBe('—')

 expect(fieldOrder()).toEqual(['lamella-count', 'edge-side', 'top-gap', 'nominal-step', 'edge-step', 'bottom-gap'])
 expect(wrapper.get('[data-test="edge-step"]').element.closest('label')?.textContent).toContain('Крайний шаг снизу')
 await wrapper.get('[data-test="bottom-gap"]').setValue('4')
 await wrapper.get('[data-test="top-gap"]').setValue('5')
 await wrapper.get('[data-test="edge-step"]').setValue('70')
 await wrapper.get('[data-test="edge-side"]').setValue('top')
 expect(fieldOrder()).toEqual(['lamella-count', 'edge-side', 'top-gap', 'edge-step', 'nominal-step', 'bottom-gap'])
 expect(wrapper.get('[data-test="edge-step"]').element.closest('label')?.textContent).toContain('Крайний шаг сверху')
 vi.mocked(getLouverLayout).mockResolvedValue({ options: [{ ...option, bottomGap: 4, topGap: 5, houseOptionCode: 'manual_top', edgeStep: 70, edgeStepSide: 'top' }], selectedCount: null })
 await wrapper.get('[data-test="top-gap"]').trigger('input'); await flushPromises()
 expect(getLouverLayout).toHaveBeenLastCalledWith(expect.objectContaining({ louverBottomGap: 4, louverTopGap: 5, louverHouseEdgeStep: 70, louverHouseEdgeStepSide: 'top' }))
 expect(lamellaCount.element.value).toBe(String(option.lamellaCount))
 expect(saveWicketData).not.toHaveBeenCalled()
 expect(wrapper.find('[data-test="accept-top_gap"]').exists()).toBe(true)
 expect(await wrapper.vm.validateBeforeLeave()).toBe(true)
 expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ louverHouseOptionCode: 'manual_top', louverBottomGap: 4, louverTopGap: 5 }))
 expect(await wrapper.vm.validateBeforeLeave()).toBe(true)
 vi.mocked(getLouverLayout).mockRejectedValueOnce({ response: { data: { message: 'Геометрия не сходится' } } })
 await wrapper.get('[data-test="edge-step"]').setValue('71'); await flushPromises()
 expect(await wrapper.vm.validateBeforeLeave()).toBe(false)
 expect(wrapper.find('[data-test="accept-manual"]').exists()).toBe(false)
 expect(lamellaCount.element.value).toBe('—')
 wrapper.unmount()
})

it('restores a saved manual option separately from automatic proposals without writes', async () => {
 savedSelection(); const calc = useCalculation(); calc.louverHouseOptionCode.value = 'manual_bottom'
 vi.mocked(getLouverCatalog).mockResolvedValue({ materials: [{ ...material, layoutCode: 'house', minInstallationStep: 60, topProfileHeight: 40 }] })
 vi.mocked(getLouverLayout).mockResolvedValue({ options: [{ ...option, houseOptionCode: 'top_gap' }], selectedCount: null, selectedOption: { ...option, bottomGap: 7, topGap: 3, houseOptionCode: 'manual_bottom', edgeStep: 65, edgeStepSide: 'bottom' } })
 const wrapper = mountForm('layout'); await flushPromises()
 expect(wrapper.get('[data-test="edge-step"]').element).toHaveProperty('value', '65')
 expect(await wrapper.vm.validateBeforeLeave()).toBe(true)
 expect(wrapper.find('[data-test="accept-manual_bottom"]').exists()).toBe(false)
 expect(saveWicketData).not.toHaveBeenCalled()
 wrapper.unmount()
})
it('explains why house lamellas do not fit and keeps manual fields and proposals', async () => {
 savedSelection()
 vi.mocked(getLouverCatalog).mockResolvedValue({ materials: [{ ...material, layoutCode: 'house', minInstallationStep: 60, topProfileHeight: 40 }] })
 vi.mocked(getLouverLayout).mockResolvedValue({ options: [{ ...option, houseOptionCode: 'top_gap' }], selectedCount: null })
 const wrapper = mountForm('layout'); await flushPromises()
 await wrapper.get('[data-test="top-gap"]').setValue('38')
 vi.mocked(getLouverLayout).mockRejectedValue({ response: { status: 422, data: { code: 1001, message: 'Ламели «Домик» не подрезаются. Измените крайний шаг, верхний или нижний отступ.' } } })
 await wrapper.get('[data-test="top-gap"]').trigger('input'); await flushPromises()
 expect(wrapper.text()).toContain('Ламели «Домик» не подрезаются.')
 expect(wrapper.text()).toContain('Можно также выбрать предложенную раскладку.')
 expect(wrapper.get('[data-test="edge-step"]').attributes('disabled')).toBeUndefined()
 expect(wrapper.find('[data-test="accept-top_gap"]').exists()).toBe(true)
 expect(wrapper.find('[data-test="recover-size"]').exists()).toBe(false)
 expect(await wrapper.vm.validateBeforeLeave()).toBe(false)
 expect(saveWicketData).not.toHaveBeenCalled()
 wrapper.unmount()
})

it('ignores a late manual preview error after the row context changes', async () => {
 savedSelection()
 vi.mocked(getLouverCatalog).mockResolvedValue({ materials: [{ ...material, layoutCode: 'house' }] })
 vi.mocked(getLouverLayout).mockResolvedValue({ options: [], selectedCount: null })
 const wrapper = mountForm('layout'); await flushPromises()
 let reject!: (error: unknown) => void
 vi.mocked(getLouverLayout).mockReturnValue(new Promise((_, failure) => { reject = failure }))
 await wrapper.get('[data-test="top-gap"]').setValue('3')
 useCalculation().productRowId.value = 99
 reject(new Error('Late failure')); await flushPromises()
 expect(wrapper.text()).not.toContain('Late failure')
 expect(wrapper.vm.canRecoverLouverLayout()).toBe(false)
 expect(saveWicketData).not.toHaveBeenCalled()
 wrapper.unmount()
})

it('marks invalid house fields red immediately, blocks forward and permits backward navigation', async () => {
 savedSelection()
 vi.mocked(getLouverCatalog).mockResolvedValue({ materials: [{ ...material, layoutCode: 'house', minInstallationStep: 60, topProfileHeight: 40 }] })
 vi.mocked(getLouverLayout).mockResolvedValue({ options: [{ ...option, houseOptionCode: 'top_gap' }], selectedCount: null })
 const wrapper = mountForm('layout'); await flushPromises()
 await wrapper.get('[data-test="bottom-gap"]').setValue('1')
 expect(wrapper.get('[data-test="bottom-gap"]').attributes('aria-invalid')).toBe('true')
 expect(useCalculation().fillingNeedsRecalculation.value).toBe(false)
 expect(wrapper.get('[data-test="next"]').attributes('disabled')).toBeDefined()
 expect(await wrapper.vm.validateBeforeLeave()).toBe(false)
 expect(await (wrapper.vm.validateBeforeLeave as (direction: string) => Promise<boolean>)('back')).toBe(true)
 expect(saveWicketData).not.toHaveBeenCalled()
 wrapper.unmount()
})

it('does not restore a stale house confirmation after changed opening geometry', async () => {
 savedSelection(); const calc = useCalculation(); calc.louverHouseOptionCode.value = 'top_gap'; calc.fillingNeedsRecalculation.value = true
 vi.mocked(getLouverCatalog).mockResolvedValue({ materials: [{ ...material, layoutCode: 'house' }] })
 vi.mocked(getLouverLayout).mockResolvedValue({ options: [{ ...option, bottomGap: 7, topGap: 4, houseOptionCode: 'top_gap' }], selectedCount: 17, selectedOption: null })
 const wrapper = mountForm('layout'); await flushPromises()
 expect(wrapper.get('[data-test="next"]').attributes('disabled')).toBeDefined()
 expect(wrapper.text()).not.toContain('Согласовано')
 expect(calc.fillingNeedsRecalculation.value).toBe(true)
 expect(saveWicketData).not.toHaveBeenCalled()
 await wrapper.get('[data-test="accept-top_gap"]').trigger('click'); await flushPromises()
 expect(saveWicketData).not.toHaveBeenCalled()
 await next(wrapper)
 expect(calc.fillingNeedsRecalculation.value).toBe(false)
 wrapper.unmount()
})

it('saves valid custom offsets and advances without agreeing to the optimal suggestion', async () => {
 savedSelection()
 vi.mocked(getLouverCatalog).mockResolvedValue({ materials: [{ ...material, layoutCode: 'house', minInstallationStep: 80, topProfileHeight: 40 }] })
 vi.mocked(getLouverLayout).mockResolvedValue({ options: [{ ...option, houseOptionCode: 'top_gap', bottomGap: 2, topGap: 28 }], selectedCount: 19 })
 const wrapper = mountForm('layout'); await flushPromises()
 vi.mocked(getLouverLayout).mockResolvedValue({ options: [{ ...option, lamellaCount: 19, bottomGap: 4, topGap: 26, houseOptionCode: 'manual_bottom', edgeStep: 90, edgeStepSide: 'bottom' }], selectedCount: 19 })
 await wrapper.get('[data-test="bottom-gap"]').setValue('4')
 await wrapper.get('[data-test="top-gap"]').setValue('26')
 await flushPromises()
 expect(wrapper.get('[data-test="next"]').attributes('disabled')).toBeUndefined()
 const previews = vi.mocked(getLouverLayout).mock.calls.length
 await wrapper.get('[data-test="next"]').trigger('click'); await flushPromises()
 expect(getLouverLayout).toHaveBeenCalledTimes(previews)
 expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ louverBottomGap: 4, louverTopGap: 26, louverHouseOptionCode: 'manual_bottom' }))
 expect(wrapper.emitted('next')).toHaveLength(1)
 wrapper.unmount()
})

it('validates every edited house field automatically without saving or pressing Next', async () => {
 savedSelection()
 vi.mocked(getLouverCatalog).mockResolvedValue({ materials: [{ ...material, layoutCode: 'house', minInstallationStep: 80, topProfileHeight: 40 }] })
 const proposal = { ...option, houseOptionCode: 'top_gap', bottomGap: 2, topGap: 28 }
 vi.mocked(getLouverLayout).mockResolvedValue({ options: [proposal], selectedCount: 19 })
 const wrapper = mountForm('layout'); await flushPromises()
 vi.mocked(getLouverLayout).mockResolvedValue({ options: [{ ...proposal, houseOptionCode: 'manual_bottom', bottomGap: 4, topGap: 26, edgeStep: 90, edgeStepSide: 'bottom' }], selectedCount: 19 })
 await wrapper.get('[data-test="bottom-gap"]').setValue('4'); await flushPromises()
 expect(getLouverLayout).toHaveBeenLastCalledWith(expect.objectContaining({ louverBottomGap: 4, louverHouseEdgeStep: 90 }))
 await wrapper.get('[data-test="top-gap"]').setValue('26'); await flushPromises()
 expect(getLouverLayout).toHaveBeenLastCalledWith(expect.objectContaining({ louverTopGap: 26 }))
 expect(wrapper.get('[data-test="next"]').attributes('disabled')).toBeUndefined()
 expect(saveWicketData).not.toHaveBeenCalled()
 vi.mocked(getLouverLayout).mockRejectedValueOnce({ response: { data: { message: 'Геометрия не сходится' } } })
 await wrapper.get('[data-test="edge-step"]').setValue('85'); await flushPromises()
 expect(wrapper.text()).toContain('Геометрия не сходится')
 expect(wrapper.get('[data-test="next"]').attributes('disabled')).toBeDefined()
 wrapper.unmount()
})

it('keeps the newest field preview when an older request fails later', async () => {
 savedSelection()
 vi.mocked(getLouverCatalog).mockResolvedValue({ materials: [{ ...material, layoutCode: 'house', minInstallationStep: 80, topProfileHeight: 40 }] })
 vi.mocked(getLouverLayout).mockResolvedValue({ options: [{ ...option, houseOptionCode: 'top_gap' }], selectedCount: 19 })
 const wrapper = mountForm('layout'); await flushPromises()
 let rejectOld!: (reason: unknown) => void
 vi.mocked(getLouverLayout).mockReturnValueOnce(new Promise((_, reject) => { rejectOld = reject }))
 await wrapper.get('[data-test="bottom-gap"]').setValue('4')
 expect(wrapper.get('[data-test="top-gap"]').attributes('disabled')).toBeUndefined()
 expect(wrapper.get('[data-test="next"]').attributes('disabled')).toBeDefined()
 vi.mocked(getLouverLayout).mockResolvedValue({ options: [{ ...option, houseOptionCode: 'manual_bottom', bottomGap: 4, topGap: 26, edgeStep: 90, edgeStepSide: 'bottom' }], selectedCount: 19 })
 await wrapper.get('[data-test="top-gap"]').setValue('26'); await flushPromises()
 rejectOld(new Error('Старый ответ')); await flushPromises()
 expect(wrapper.text()).not.toContain('Старый ответ')
 expect(wrapper.get('[data-test="next"]').attributes('disabled')).toBeUndefined()
 expect(saveWicketData).not.toHaveBeenCalled()
 wrapper.unmount()
})

it('marks a matching proposal disabled and saves it when advancing', async () => {
 savedSelection()
 vi.mocked(getLouverCatalog).mockResolvedValue({ materials: [{ ...material, layoutCode: 'house', topProfileHeight: 40 }] })
 vi.mocked(getLouverLayout).mockResolvedValue({ options: [{ ...option, bottomGap: 7, topGap: 4, houseOptionCode: 'top_gap' }], selectedCount: 17 })
 const wrapper = mountForm('layout'); await flushPromises()
 expect(wrapper.get('[data-test="accept-top_gap"]').attributes('disabled')).toBeUndefined()
 await wrapper.get('[data-test="top-gap"]').setValue('4')
 const button = wrapper.get('[data-test="accept-top_gap"]')
 expect(button.text()).toBe('Согласовано')
 expect(button.attributes('disabled')).toBeDefined()
 expect(button.classes()).toContain('bg-green-100')
 expect(saveWicketData).not.toHaveBeenCalled()
 expect(await wrapper.vm.validateBeforeLeave()).toBe(true)
 expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ louverHouseOptionCode: 'top_gap', louverTopGap: 4 }))
 wrapper.unmount()
})

it('can apply the optimal suggestion while an edited preview is pending', async () => {
 savedSelection()
 vi.mocked(getLouverCatalog).mockResolvedValue({ materials: [{ ...material, layoutCode: 'house' }] })
 vi.mocked(getLouverLayout).mockResolvedValue({ options: [{ ...option, houseOptionCode: 'top_gap' }], selectedCount: 17 })
 const wrapper = mountForm('layout'); await flushPromises()
 let resolveOld!: (value: Awaited<ReturnType<typeof getLouverLayout>>) => void
 vi.mocked(getLouverLayout).mockReturnValueOnce(new Promise(resolve => { resolveOld = resolve }))
 await wrapper.get('[data-test="top-gap"]').setValue('4')
 await wrapper.get('[data-test="accept-top_gap"]').trigger('click'); await flushPromises()
 expect(wrapper.get('[data-test="next"]').attributes('disabled')).toBeUndefined()
 resolveOld({ options: [], selectedCount: null }); await flushPromises()
 expect(wrapper.get('[data-test="next"]').attributes('disabled')).toBeUndefined()
 wrapper.unmount()
})
