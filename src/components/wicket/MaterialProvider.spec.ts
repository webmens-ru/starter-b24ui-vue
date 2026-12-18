import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { useCalculation } from '../../composables/useCalculation'
import { saveWicketData } from '../../app/api/wicket'
import MaterialProvider from './MaterialProvider.vue'
import { useFillingSideDraft } from './shared/useFillingSideDraft'

vi.mock('../../app/api/wicket', async original => ({
  ...(await original<typeof import('../../app/api/wicket')>()),
  saveWicketData: vi.fn().mockResolvedValue(undefined),
}))

const button = { props: ['label', 'disabled'], template: '<button :disabled="disabled">{{ label }}</button>' }
const components = Object.entries(import.meta.glob('./type*/*FillSide.vue', { eager: true })) as Array<[string, { default: any }]>

describe('re-enabling filling', () => {
  beforeEach(() => {
    sessionStorage.clear()
    setActivePinia(createPinia())
    const calc = useCalculation()
    calc.orderId.value = 42
    calc.productRowId.value = 7
    vi.clearAllMocks()
  })

  it.each(components)('%s shows a note only for customer filling', async (path, module) => {
    const calc = useCalculation()
    const modelId = path.match(/type(\d+)/)![1]!
    calc.modelId.value = modelId
    calc.fillSide.value = 0
    const wrapper = mount(module.default, { global: { stubs: { B24Button: button } } })
    try {
      await flushPromises()
      expect(wrapper.find('textarea#customerFillingNote').exists()).toBe(false)
      await wrapper.get('input[name="providesMaterial"][value="customer"]').setValue()
      await flushPromises()

      const note = wrapper.get('textarea#customerFillingNote')
      await note.setValue('Материал заказчика\nПередать в цех')
      await flushPromises()
      expect(saveWicketData).not.toHaveBeenCalled()
      await wrapper.findAll('button').find(item => item.text() === 'Далее')!.trigger('click')
      await flushPromises()
      expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({
        customerSidingNote: 'Материал заказчика\nПередать в цех',
      }))
      await wrapper.get('input[name="providesMaterial"][value="manufacturer"]').setValue()
      await flushPromises()
      expect(wrapper.find('textarea#customerFillingNote').exists()).toBe(false)
    } finally { wrapper.unmount() }
  })

  it('restores a customer note for profnastil on both sides when opening an order', () => {
    const calc = useCalculation()
    const note = 'Материал заказчика\nПередать в цех'
    calc.loadFromApi({
      modelId: '2',
      providesMaterialCode: 'customer',
      fillingSideCount: 2,
      materialFacadeGroupCode: 'profnastil',
      materialYardGroupCode: 'profnastil',
      customerSidingNote: note,
    })
    const wrapper = mount(MaterialProvider, {
      props: { defaultFacadeGroup: 'profnastil', selection: useFillingSideDraft(calc).selection },
    })
    try {
      expect(wrapper.get<HTMLTextAreaElement>('textarea#customerFillingNote').element.value).toBe(note)
    } finally { wrapper.unmount() }
  })

  it.each(components)('%s restores and persists a valid orientation after no filling', async (path, module) => {
    const calc = useCalculation()
    calc.modelId.value = path.match(/type(\d+)/)![1]!
    calc.raspolozheniyePolotna.value = 'horizontal'
    const wrapper = mount(module.default, { global: { stubs: { B24Button: button } } })
    try {
      await flushPromises()
      await wrapper.get('input[name="providesMaterial"][value="none"]').setValue()
      await flushPromises()
      expect(calc.raspolozheniyePolotna.value).toBe('horizontal')
      expect(saveWicketData).not.toHaveBeenCalled()
      const next = wrapper.findAll('button').find(item => item.text() === 'Далее')!
      await next.trigger('click')
      await flushPromises()
      expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ fillingSideCount: 0, fillingOrientationCode: 'horizontal' }))
      await wrapper.get('input[name="providesMaterial"][value="manufacturer"]').setValue()
      await flushPromises()
      expect(calc.fillSide.value).toBe(0)
      await next.trigger('click')
      await flushPromises()
      expect(calc.fillSide.value).toBe(1)
      const orientation = 'horizontal'
      expect(calc.raspolozheniyePolotna.value).toBe(orientation)
      expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ fillingOrientationCode: orientation }))
    } finally { wrapper.unmount() }
  })
})
