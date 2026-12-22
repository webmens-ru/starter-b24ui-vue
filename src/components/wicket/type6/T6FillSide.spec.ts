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
 const wrapper = mount(Component, { global: { stubs: { B24Button: { props: ['label'], template: '<button>{{ label }}</button>' }, MaterialProvider: true } } }); await flushPromises()
 expect(saveWicketData).not.toHaveBeenCalled()
 expect(calc.raspolozheniyePolotna.value).toBe('vertical')
 expect(calc.idFacade.value).toBe(77)
 wrapper.unmount()
})
it('initializes a fresh draft with fixed horizontal street-side filling', async () => {
 const calc = useCalculation(); calc.fillSide.value = null; calc.materialFacadeGlob.value = 'louver'
 const wrapper = mount(Component, { global: { stubs: { B24Button: { props: ['label'], template: '<button>{{ label }}</button>' }, MaterialProvider: true } } }); await flushPromises()
 expect(saveWicketData).not.toHaveBeenCalled()
 const options = wrapper.findAll<HTMLInputElement>('input[name="fillingOrientationCode"]')
 expect(options).toHaveLength(1)
 expect(options[0]!.element.checked).toBe(true)
 expect(options[0]!.element.value).toBe('horizontal')
 expect(wrapper.text()).toContain('Горизонтально')
 const next = wrapper.findAll('button').find(button => button.text() === 'Далее')!
 await next.trigger('click')
 await flushPromises()
 expect(wrapper.emitted('next')).toHaveLength(1)
 expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ fillSide: 1, fillingOrientationCode: 'horizontal' }))
 wrapper.unmount()
})

it('shows only the fixed direction for either provider and hides the entire block without filling', async () => {
  const calc = useCalculation()
  calc.fillSide.value = 1
  calc.providesMaterial.value = 'manufacturer'
  calc.materialFacadeGlob.value = 'louver'
  const wrapper = mount(Component, {
    global: { stubs: { B24Button: { props: ['label'], template: '<button>{{ label }}</button>' } } },
  })

  expect(wrapper.text().indexOf('Расположение полотна')).toBeLessThan(wrapper.text().indexOf('Материал заполнения'))
  expect(wrapper.get('img[alt="Горизонтально"]').attributes('src')).toContain('w_g_1.1.png')
  for (const provider of ['manufacturer', 'none', 'customer']) {
    await wrapper.get(`input[name="providesMaterial"][value="${provider}"]`).setValue(true)
    const options = wrapper.findAll<HTMLInputElement>('input[name="fillingOrientationCode"]')
    expect(options).toHaveLength(provider === 'none' ? 0 : 1)
    if (provider === 'none') {
      expect(wrapper.text()).not.toContain('Расположение полотна')
    } else {
      expect(options[0]!.element.checked).toBe(true)
      expect(options[0]!.element.value).toBe('horizontal')
      expect(wrapper.text()).not.toContain('Вертикально')
    }
  }
  expect(saveWicketData).not.toHaveBeenCalled()
  wrapper.unmount()
})

it('restores a failed no-filling confirmation and applies it only after retry', async () => {
  sessionStorage.clear()
  const calc = useCalculation()
  calc.fillSide.value = 1
  calc.materialFacadeGlob.value = 'louver'
  calc.idFacade.value = 77
  const mountStep = () => mount(Component, {
    global: { stubs: { B24Button: { props: ['label'], template: '<button>{{ label }}</button>' } } },
  })
  const before = mountStep()
  await before.get('input[name="providesMaterial"][value="none"]').setValue(true)
  expect(before.find('input[name="fillingOrientationCode"]').exists()).toBe(false)
  expect(saveWicketData).not.toHaveBeenCalled()
  vi.mocked(saveWicketData).mockRejectedValueOnce(new Error('offline'))
  await before.findAll('button').find(button => button.text() === 'Далее')!.trigger('click')
  await flushPromises()
  expect(before.emitted('next')).toBeUndefined()
  expect(before.text()).toContain('Не удалось сохранить заполнение')
  expect(calc.fillSide.value).toBe(1)
  expect(calc.idFacade.value).toBe(77)
  before.unmount()

  const restored = mountStep()
  await flushPromises()
  expect(restored.get<HTMLInputElement>('input[name="providesMaterial"][value="none"]').element.checked).toBe(true)
  expect(saveWicketData).toHaveBeenCalledTimes(1)
  await restored.findAll('button').find(button => button.text() === 'Далее')!.trigger('click')
  await flushPromises()
  expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ fillingSideCount: 0 }))
  expect(restored.emitted('next')).toHaveLength(1)
  expect(calc.fillSide.value).toBe(0)
  expect(calc.idFacade.value).toBe('')
  restored.unmount()
  sessionStorage.clear()
})
