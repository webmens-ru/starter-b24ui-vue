import { beforeEach, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import Component from './T6FillSide.vue'
import { useCalculation } from '../../../composables/useCalculation'
import { saveWicketData } from '../../../app/api/wicket'
vi.mock('../../../app/api/wicket', async original => ({ ...(await original<typeof import('../../../app/api/wicket')>()), saveWicketData: vi.fn().mockResolvedValue({}), recalculate: vi.fn() }))
beforeEach(() => { setActivePinia(createPinia()); vi.clearAllMocks(); const calc = useCalculation(); calc.orderId.value = 1; calc.productRowId.value = 3; calc.modelId.value = '6' })
it('does not save or normalize a restored historical material/orientation on mount', async () => {
 const calc = useCalculation(); calc.fillSide.value = 1; calc.materialFacadeGlob.value = 'louver'; calc.idFacade.value = 77; calc.raspolozheniyePolotna.value = 'vertical'
 const wrapper = mount(Component, { global: { stubs: ['B24Button', 'MaterialProvider'] } }); await flushPromises()
 expect(saveWicketData).not.toHaveBeenCalled()
 expect(calc.raspolozheniyePolotna.value).toBe('vertical')
 expect(calc.idFacade.value).toBe(77)
 wrapper.unmount()
})
it('initializes a fresh draft with fixed horizontal street-side filling', async () => {
 const calc = useCalculation(); calc.fillSide.value = null; calc.materialFacadeGlob.value = 'louver'
 const wrapper = mount(Component, { global: { stubs: ['B24Button', 'MaterialProvider'] } }); await flushPromises()
 expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ fillSide: 1, fillingOrientationCode: 'horizontal' }))
 wrapper.unmount()
})
