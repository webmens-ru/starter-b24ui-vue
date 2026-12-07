import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { useCalculation } from '../../composables/useCalculation'
import { saveWicketData } from '../../app/api/wicket'
import MaterialProvider from './MaterialProvider.vue'

vi.mock('../../app/api/wicket', async original => ({
  ...(await original<typeof import('../../app/api/wicket')>()),
  saveWicketData: vi.fn().mockResolvedValue(undefined),
}))

const components = Object.entries(import.meta.glob('./type*/*FillSide.vue', { eager: true })) as Array<[string, { default: any }]>

describe('re-enabling filling', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    const calc = useCalculation()
    calc.orderId.value = 42
    calc.productRowId.value = 7
    vi.clearAllMocks()
  })

  it.each(components)('%s shows a note only for customer siding', async (path, module) => {
    const calc = useCalculation()
    const modelId = path.match(/type(\d+)/)![1]!
    calc.modelId.value = modelId
    calc.fillSide.value = 0
    const wrapper = mount(module.default, { global: { stubs: ['B24Button'] } })
    try {
      await flushPromises()
      expect(wrapper.find('textarea#customerSidingNote').exists()).toBe(false)
      await wrapper.get('input[name="providesMaterial"][value="customer"]').setValue()
      await flushPromises()

      const note = wrapper.find('textarea#customerSidingNote')
      expect(note.exists()).toBe(['1', '5', '7'].includes(modelId))
      if (note.exists()) {
        await note.setValue('Сайдинг заказчика\nПередать в цех')
        await flushPromises()
        expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({
          customerSidingNote: 'Сайдинг заказчика\nПередать в цех',
        }))
        await wrapper.get('input[name="providesMaterial"][value="manufacturer"]').setValue()
        await flushPromises()
        expect(wrapper.find('textarea#customerSidingNote').exists()).toBe(false)
      }
    } finally { wrapper.unmount() }
  })

  it('restores a customer note for siding on the yard side when opening an order', () => {
    const calc = useCalculation()
    const note = 'Сайдинг заказчика\nПередать в цех'
    calc.loadFromApi({
      modelId: '1',
      providesMaterialCode: 'customer',
      fillingSideCount: 2,
      materialFacadeGroupCode: 'profnastil',
      materialYardGroupCode: 'siding',
      customerSidingNote: note,
    })
    const wrapper = mount(MaterialProvider, {
      props: { defaultFacadeGroup: 'siding', persist: async () => {} },
    })
    try {
      expect(wrapper.get<HTMLTextAreaElement>('textarea#customerSidingNote').element.value).toBe(note)
    } finally { wrapper.unmount() }
  })

  it.each(components)('%s restores and persists a valid orientation after no filling', async (path, module) => {
    const calc = useCalculation()
    calc.modelId.value = path.match(/type(\d+)/)![1]!
    calc.raspolozheniyePolotna.value = 'horizontal'
    const wrapper = mount(module.default, { global: { stubs: ['B24Button'] } })
    try {
      await flushPromises()
      await wrapper.get('input[name="providesMaterial"][value="none"]').setValue()
      await flushPromises()
      expect(calc.raspolozheniyePolotna.value).toBe(null)
      expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ fillingSideCount: 0 }))
      await wrapper.get('input[name="providesMaterial"][value="manufacturer"]').setValue()
      await flushPromises()
      expect(calc.fillSide.value).toBe(1)
      const orientation = calc.modelId.value === '6' ? 'horizontal' : 'vertical'
      expect(calc.raspolozheniyePolotna.value).toBe(orientation)
      expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ fillingOrientationCode: orientation }))
    } finally { wrapper.unmount() }
  })
})
