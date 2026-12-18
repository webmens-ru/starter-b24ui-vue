import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import MaterialProvider from './MaterialProvider.vue'
import T3FillSide from './type3/T3FillSide.vue'
import { useFillingSideDraft } from './shared/useFillingSideDraft'
import { useCalculation } from '../../composables/useCalculation'
import { recalculate, saveWicketData } from '../../app/api/wicket'
import * as orientations from '../../app/fillingOrientations'

vi.mock('../../app/api/wicket', async original => ({
  ...(await original<typeof import('../../app/api/wicket')>()),
  saveWicketData: vi.fn().mockResolvedValue(undefined),
  recalculate: vi.fn().mockResolvedValue({ priceDealer: 100, priceRetail: 150 }),
}))

describe('explicit filling orientation choice', () => {
  beforeEach(() => {
    sessionStorage.clear()
    setActivePinia(createPinia())
    const calc = useCalculation()
    calc.orderId.value = 42
    calc.productRowId.value = 7
    calc.modelId.value = '2'
    calc.setActivePage('page2')
    vi.clearAllMocks()
  })

  it.each(['', null] as const)('does not repair or autosave unresolved %s on mount', async value => {
    const calc = useCalculation()
    calc.raspolozheniyePolotna.value = value
    calc.priceRetail.value = 1000
    const wrapper = mount(MaterialProvider, { props: { selection: useFillingSideDraft(calc).selection, defaultFacadeGroup: 'profnastil' } })
    await flushPromises()
    expect(calc.raspolozheniyePolotna.value).toBe(value)
    expect(saveWicketData).not.toHaveBeenCalled()
    expect(recalculate).not.toHaveBeenCalled()
    expect(calc.getBaseSavePayload().reachedStep).toBe('page2')
    expect(wrapper.find('input[name="fillingOrientationCode"]:checked').exists()).toBe(false)
    expect(wrapper.text()).toContain('Выберите расположение полотна')
    wrapper.unmount()
  })

  it('places the orientation before the material supplier and shows it without filling, and hides it for fixed louvers', () => {
    const calc = useCalculation()
    calc.fillSide.value = 1
    const wrapper = mount(MaterialProvider, { props: { selection: useFillingSideDraft(calc).selection, defaultFacadeGroup: 'profnastil' } })
    const direction = wrapper.get('input[name="fillingOrientationCode"]').element
    const supplier = wrapper.get('input[name="providesMaterial"]').element
    expect(direction.compareDocumentPosition(supplier) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    wrapper.unmount()
    for (const [model, sideCount] of [['6', 1], ['2', 0]] as const) {
      calc.modelId.value = model
      calc.fillSide.value = sideCount
      const hidden = mount(MaterialProvider, { props: { selection: useFillingSideDraft(calc).selection, defaultFacadeGroup: 'profnastil' } })
      expect(hidden.find('input[name="fillingOrientationCode"]').exists()).toBe(sideCount === 0)
      hidden.unmount()
    }
  })

  it('selects the same draft code after changing both display labels and explicitly repairs only orientation', async () => {
    const options = vi.spyOn(orientations, 'fillingOrientationOptions').mockReturnValue([
      { value: 'vertical', label: 'Вариант А' }, { value: 'horizontal', label: 'Вариант Б' },
    ])
    const calc = useCalculation()
    calc.raspolozheniyePolotna.value = ''
    calc.fillSide.value = ''
    const { selection } = useFillingSideDraft(calc)
    const wrapper = mount(MaterialProvider, { props: { selection, defaultFacadeGroup: 'profnastil' } })
    try {
      await flushPromises()
      expect(wrapper.text()).toContain('Вариант Б')
      await wrapper.get('input[name="fillingOrientationCode"][value="horizontal"]').setValue()
      await flushPromises()
      expect(selection.raspolozheniyePolotna.value).toBe('horizontal')
      expect(calc.raspolozheniyePolotna.value).toBe('')
      expect(calc.fillSide.value).toBe('')
      expect(saveWicketData).not.toHaveBeenCalled()
      expect(wrapper.get('img[alt="Вариант Б"]').attributes('src')).toContain('w_g_1.1.png')
    } finally {
      wrapper.unmount()
      options.mockRestore()
    }
  })
  it('keeps a failed type3 orientation change dirty and retries atomic geometry clearing', async () => {
    const calc = useCalculation()
    calc.modelId.value = '3'
    calc.fillSide.value = 2
    calc.idFacade.value = 91
    calc.idYard.value = 92
    calc.raspolozheniyePolotna.value = 'vertical'
    calc.gapName.value = 20
    calc.materialFacadeGlob.value = 'fence'
    calc.materialYardGlob.value = 'fence'
    const wrapper = mount(T3FillSide, { global: { stubs: {
      B24Button: { props: ['label'], template: '<button>{{ label }}</button>' },
    } } })
    await flushPromises()
    vi.mocked(saveWicketData).mockRejectedValueOnce(new Error('offline'))
    await wrapper.get('input[value="horizontal"]').setValue()
    await flushPromises()
    expect(saveWicketData).not.toHaveBeenCalled()
    expect(calc.fillingNeedsRecalculation.value).toBe(false)
    const next = wrapper.findAll('button').find(item => item.text() === 'Далее')!
    await next.trigger('click')
    await flushPromises()
    expect(calc.gapName.value).toBe(20)
    expect(wrapper.text()).toContain('Не удалось сохранить')
    expect(calc.raspolozheniyePolotna.value).toBe('vertical')
    await next.trigger('click')
    await flushPromises()
    expect(wrapper.emitted('next')).toHaveLength(1)
    expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({
      fillingOrientationCode: 'horizontal', gapName: null, layingFacadeCode: null,
      layingYardCode: null, gapYardMm: null, yardTrimCode: null,
    }))
    expect(calc.gapName.value).toBeNull()
    expect(calc.idFacade.value).toBe(91)
    expect(calc.idYard.value).toBe(92)
    wrapper.unmount()
  })

})
