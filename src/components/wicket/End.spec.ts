import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useCalculation } from '../../composables/useCalculation'
import End from './End.vue'
import { WICKET_ROUTE_KEY } from '../../pages/wicket/wicketRoute'
import { type3Route } from '../../pages/wicket/type3Route'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  finalCalculate: vi.fn(),
  saveWicketData: vi.fn(),
  fetchSavedOrderPrice: vi.fn(),
  deleteCalculation: vi.fn(),
  navigateToProductRows: vi.fn(),
}))

vi.mock('vue-router', () => ({ useRouter: () => ({ push: mocks.push }) }))
vi.mock('../../app/api/wicket', () => ({
  finalCalculate: mocks.finalCalculate,
  saveWicketData: mocks.saveWicketData,
  fetchSavedOrderPrice: mocks.fetchSavedOrderPrice,
  deleteCalculation: mocks.deleteCalculation,
}))
vi.mock('../../app/productRowReturnNavigation', () => ({ navigateToProductRows: mocks.navigateToProductRows }))

const ButtonStub = {
  props: ['label', 'disabled'],
  emits: ['click'],
  template: '<button :disabled="disabled" @click="$emit(\'click\')">{{ label }}<slot /></button>',
}
const ModalStub = { template: '<div><slot /><slot name="footer" :close="() => undefined" /></div>' }

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(currentResolve => {
    resolve = currentResolve
  })
  return { promise, resolve }
}

describe('End order composition navigation', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    const calc = useCalculation()
    calc.orderId.value = 42
    calc.productRowId.value = 7
    calc.modelId.value = '1'
    mocks.saveWicketData.mockResolvedValue(undefined)
    mocks.fetchSavedOrderPrice.mockResolvedValue({ hasSavedPrice: false, isActual: false })
    mocks.finalCalculate.mockResolvedValue({ priceRetail: '1000.00', priceDealer: '800.00' })
    mocks.deleteCalculation.mockResolvedValue(undefined)
  })

  it('calculates only after the current step is ready', async () => {
    const beforeCalculate = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    const wrapper = mount(End, { props: { embedded: true, beforeCalculate }, global: {
      stubs: { B24Button: ButtonStub, B24Modal: ModalStub },
    } })
    const button = wrapper.findAll('button').find(candidate => candidate.text() === 'Рассчитать')!
    await button.trigger('click')
    await flushPromises()
    expect(mocks.finalCalculate).not.toHaveBeenCalled()
    await button.trigger('click')
    await flushPromises()
    expect(mocks.finalCalculate).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it.each([false, true])('validates saved picket laying on final screen (dirty=%s)', async dirty => {
    const calc = useCalculation()
    calc.modelId.value = '3'; calc.fillSide.value = 2
    calc.materialFacadeGlob.value = calc.materialYardGlob.value = 'fence'
    calc.idFacade.value = 1; calc.idYard.value = 1
    calc.layingFacadeCode.value = calc.layingYardCode.value = 'gap'
    calc.gapName.value = calc.gapYardMm.value = 46
    calc.thicknessFacade.value = calc.thicknessYard.value = '100'
    calc.yardTrimCode.value = 'edge'
    calc.fillingNeedsRecalculation.value = dirty
    const filling = type3Route.sections.find(section => section.menu.page === 'page2')!
    const wrapper = mount(End, { global: {
      provide: { [WICKET_ROUTE_KEY as symbol]: { ...type3Route, validations: (state: Parameters<typeof filling.validate>[0]) => new Map([['page2', filling.validate(state)]]) } },
      stubs: { B24Button: ButtonStub, B24Modal: ModalStub, Transition: false },
    } })
    await flushPromises()
    await wrapper.findAll('button').find(button => button.text().includes('Рассчитать'))!.trigger('click')
    await flushPromises()
    expect(mocks.finalCalculate).toHaveBeenCalledTimes(dirty ? 0 : 1)
    wrapper.unmount()
  })

  it('shows the specific catalog problem returned by the final calculation', async () => {
    mocks.finalCalculate.mockRejectedValueOnce({
      response: {
        status: 422,
        data: { error: 'Не удалось рассчитать цену', problems: [{ message: 'Заглушка 60×60 не настроена' }] },
      },
    })
    const wrapper = mount(End, { global: { stubs: { B24Button: ButtonStub, B24Modal: ModalStub, Transition: false } } })
    await flushPromises()
    await wrapper.findAll('button').find(button => button.text().includes('Рассчитать'))!.trigger('click')
    await flushPromises()
    const errorModal = wrapper.findAllComponents({ name: 'Modal' }).find(modal => modal.props('title') === 'Ошибка')
    expect(errorModal?.props('description')).toBe('Заглушка 60×60 не настроена')
    wrapper.unmount()
  })

  it('blocks direct calculation with pending cover colors even without a route provider', async () => {
    const c = useCalculation(); c.coverStripDrafts.value = [{ materialItemId: 10, parameters: [{ attributeId: 5, colorId: 2 }], requiresColorConfirmation: true }]
    const wrapper = mount(End, { global: { stubs: { B24Button: ButtonStub, B24Modal: ModalStub, Transition: false } } })
    await flushPromises()
    await wrapper.findAll('button').find(button => button.text().includes('Рассчитать'))!.trigger('click'); await flushPromises()
    expect(mocks.finalCalculate).not.toHaveBeenCalled()
    expect(mocks.saveWicketData).not.toHaveBeenCalled(); wrapper.unmount()
  })

  it('shows calculated prices and stays on the calculation step after a successful calculation', async () => {
    const wrapper = mount(End, {
      global: { stubs: { B24Button: ButtonStub, B24Modal: ModalStub, Transition: false } },
    })
    await flushPromises()
    const savesAfterMount = mocks.saveWicketData.mock.calls.length

    await wrapper.findAll('button').find(button => button.text().includes('Рассчитать'))!.trigger('click')
    await flushPromises()

    expect(mocks.finalCalculate).toHaveBeenCalledWith(expect.objectContaining({
      orderId: 42,
      productRowId: 7,
      modelId: '1',
    }))
    expect(wrapper.text()).toContain('1000.00 ₽')
    expect(wrapper.text()).toContain('800.00 ₽')
    expect(mocks.saveWicketData).toHaveBeenCalledTimes(savesAfterMount + 1)
    expect(mocks.saveWicketData.mock.calls[mocks.saveWicketData.mock.calls.length - 1]?.[0]).toEqual(expect.objectContaining({
      reachedStep: 'page12',
    }))
    expect(mocks.navigateToProductRows).not.toHaveBeenCalled()
  })

  it('updates calculated prices when the user recalculates on the same step', async () => {
    mocks.finalCalculate
      .mockResolvedValueOnce({ priceRetail: '1000.00', priceDealer: '800.00' })
      .mockResolvedValueOnce({ priceRetail: '1200.00', priceDealer: '950.00' })
    const wrapper = mount(End, {
      global: { stubs: { B24Button: ButtonStub, B24Modal: ModalStub, Transition: false } },
    })
    await flushPromises()
    const calculateButton = wrapper.findAll('button').find(button => button.text().includes('Рассчитать'))!

    await calculateButton.trigger('click')
    await flushPromises()
    await calculateButton.trigger('click')
    await flushPromises()

    expect(mocks.finalCalculate).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('1200.00 ₽')
    expect(wrapper.text()).toContain('950.00 ₽')
    expect(mocks.navigateToProductRows).not.toHaveBeenCalled()
  })

  it('returns to product rows only when the user clicks «К заказу»', async () => {
    const wrapper = mount(End, {
      global: { stubs: { B24Button: ButtonStub, B24Modal: ModalStub, Transition: false } },
    })
    await flushPromises()

    await wrapper.findAll('button').find(button => button.text().includes('К заказу'))!.trigger('click')

    expect(mocks.navigateToProductRows).toHaveBeenCalledTimes(1)
  })

  it('renders the order button in the summary when its target is available', async () => {
    const target = document.createElement('div')
    document.body.append(target)
    const wrapper = mount(End, {
      props: { orderButtonTarget: target },
      global: { stubs: { B24Button: ButtonStub, B24Modal: ModalStub, Transition: false } },
    })
    await flushPromises()

    expect(wrapper.text()).not.toContain('К заказу')
    expect(target.textContent).toContain('К заказу')
    target.querySelector('button')!.click()
    expect(mocks.navigateToProductRows).toHaveBeenCalledTimes(1)

    await wrapper.setProps({ orderButtonTarget: null })
    expect(wrapper.text()).toContain('К заказу')
    expect(target.textContent).toBe('')
    wrapper.unmount()
    target.remove()
  })

  it('calculates from the summary and restores the button when the summary is hidden', async () => {
    const target = document.createElement('div')
    document.body.append(target)
    const wrapper = mount(End, {
      props: { calculateButtonTarget: target },
      global: { stubs: { B24Button: ButtonStub, B24Modal: ModalStub, Transition: false } },
    })
    await flushPromises()
    expect(wrapper.findAll('button').some(button => button.text() === 'Рассчитать')).toBe(false)
    expect(target.textContent?.trim()).toBe('Рассчитать')
    target.querySelector('button')!.click()
    await flushPromises()
    expect(mocks.finalCalculate).toHaveBeenCalledTimes(1)

    await wrapper.setProps({ calculateButtonTarget: null })
    expect(wrapper.findAll('button').some(button => button.text() === 'Рассчитать')).toBe(true)
    expect(target.textContent).toBe('')
    wrapper.unmount()
    target.remove()
  })

  it('calculates in the materials step without rendering the final screen', async () => {
    const calc = useCalculation()
    calc.setActivePage('page_additional_materials')
    const wrapper = mount(End, {
      props: { embedded: true },
      global: { stubs: { B24Button: ButtonStub, B24Modal: ModalStub, Transition: false } },
    })
    await flushPromises()
    expect(mocks.saveWicketData).not.toHaveBeenCalled()
    expect(wrapper.text()).not.toContain('Не сохранять расчёт')
    await wrapper.findAll('button').find(button => button.text() === 'Рассчитать')!.trigger('click')
    await flushPromises()
    expect(mocks.finalCalculate).toHaveBeenCalledTimes(1)
    expect(calc.activePage.value).toBe('page_additional_materials')
    expect(calc.priceRetail.value).toBe('1000.00')
    expect(wrapper.text()).not.toContain('Результат расчёта')
    wrapper.unmount()
  })

  it('deletes through the serialized wicket calculation API and returns to the order composition', async () => {
    const wrapper = mount(End, {
      global: { stubs: { B24Button: ButtonStub, B24Modal: ModalStub, Transition: false } },
    })
    await flushPromises()

    await wrapper.findAll('button').find(button => button.text().includes('Не сохранять расчёт'))!.trigger('click')
    await flushPromises()
    const confirmButtons = [...document.body.querySelectorAll('button')]
      .filter(button => button.textContent?.includes('Да, удалить'))
    const confirmButton = confirmButtons[confirmButtons.length - 1]
    expect(confirmButton).toBeDefined()
    confirmButton!.click()
    await flushPromises()

    expect(mocks.deleteCalculation).toHaveBeenCalledWith({
      orderId: 42,
      productRowId: 7,
      modelId: '1',
    })
    expect(mocks.navigateToProductRows).toHaveBeenCalledTimes(1)
  })

  it('does not navigate away when conflict-aware deletion rejects with a 409', async () => {
    mocks.deleteCalculation.mockRejectedValueOnce({ response: { status: 409 } })
    const wrapper = mount(End, {
      global: { stubs: { B24Button: ButtonStub, B24Modal: ModalStub, Transition: false } },
    })
    await flushPromises()

    await wrapper.findAll('button').find(button => button.text().includes('Не сохранять расчёт'))!.trigger('click')
    await flushPromises()
    const confirmButtons = [...document.body.querySelectorAll('button')]
      .filter(button => button.textContent?.includes('Да, удалить'))
    const confirmButton = confirmButtons[confirmButtons.length - 1]
    confirmButton!.click()
    await flushPromises()

    expect(mocks.deleteCalculation).toHaveBeenCalledWith({ orderId: 42, productRowId: 7, modelId: '1' })
    expect(mocks.navigateToProductRows).not.toHaveBeenCalled()
  })

  it('ignores a calculation result that arrives after End unmounts', async () => {
    const calculation = deferred<{ priceRetail: string, priceDealer: string }>()
    mocks.finalCalculate.mockReturnValueOnce(calculation.promise)
    const calc = useCalculation()
    calc.priceRetail.value = '500.00'
    calc.priceDealer.value = '400.00'
    const wrapper = mount(End, {
      global: { stubs: { B24Button: ButtonStub, B24Modal: ModalStub, Transition: false } },
    })
    await flushPromises()
    const savesBeforeCalculation = mocks.saveWicketData.mock.calls.length

    await wrapper.findAll('button').find(button => button.text().includes('Рассчитать'))!.trigger('click')
    await vi.waitFor(() => expect(mocks.finalCalculate).toHaveBeenCalledTimes(1))
    wrapper.unmount()
    calculation.resolve({ priceRetail: '1000.00', priceDealer: '800.00' })
    await flushPromises()

    expect(calc.priceRetail.value).toBe('500.00')
    expect(calc.priceDealer.value).toBe('400.00')
    expect(mocks.saveWicketData).toHaveBeenCalledTimes(savesBeforeCalculation)
    expect(mocks.navigateToProductRows).not.toHaveBeenCalled()
  })

  it('ignores a calculation response that arrives after returning to product rows', async () => {
    const calculation = deferred<{ priceRetail: string, priceDealer: string }>()
    mocks.finalCalculate.mockReturnValueOnce(calculation.promise)
    const calc = useCalculation()
    calc.priceRetail.value = '500.00'
    calc.priceDealer.value = '400.00'
    const wrapper = mount(End, {
      global: { stubs: { B24Button: ButtonStub, B24Modal: ModalStub, Transition: false } },
    })
    await flushPromises()
    const savesBeforeCalculation = mocks.saveWicketData.mock.calls.length

    await wrapper.findAll('button').find(button => button.text().includes('Рассчитать'))!.trigger('click')
    await vi.waitFor(() => expect(mocks.finalCalculate).toHaveBeenCalledTimes(1))
    await wrapper.findAll('button').find(button => button.text().includes('К заказу'))!.trigger('click')
    calculation.resolve({ priceRetail: '1000.00', priceDealer: '800.00' })
    await flushPromises()

    expect(mocks.navigateToProductRows).toHaveBeenCalledTimes(1)
    expect(calc.priceRetail.value).toBe('500.00')
    expect(calc.priceDealer.value).toBe('400.00')
    expect(mocks.saveWicketData).toHaveBeenCalledTimes(savesBeforeCalculation)
  })

  it('ignores a delete completion that arrives after End unmounts', async () => {
    const deletion = deferred<void>()
    mocks.deleteCalculation.mockReturnValueOnce(deletion.promise)
    const wrapper = mount(End, {
      global: { stubs: { B24Button: ButtonStub, B24Modal: ModalStub, Transition: false } },
    })
    await flushPromises()

    await wrapper.findAll('button').find(button => button.text().includes('Не сохранять расчёт'))!.trigger('click')
    await flushPromises()
    const confirmButtons = [...document.body.querySelectorAll('button')]
      .filter(button => button.textContent?.includes('Да, удалить'))
    const confirmButton = confirmButtons[confirmButtons.length - 1]
    expect(confirmButton).toBeDefined()
    confirmButton!.click()
    await vi.waitFor(() => expect(mocks.deleteCalculation).toHaveBeenCalledTimes(1))
    wrapper.unmount()
    deletion.resolve()
    await flushPromises()

    expect(mocks.navigateToProductRows).not.toHaveBeenCalled()
  })

  it('sends one terminal navigation when «К заказу» is clicked twice', async () => {
    const wrapper = mount(End, {
      global: { stubs: { B24Button: ButtonStub, B24Modal: ModalStub, Transition: false } },
    })
    await flushPromises()
    const button = wrapper.findAll('button').find(item => item.text().includes('К заказу'))!

    await button.trigger('click')
    await button.trigger('click')

    expect(mocks.navigateToProductRows).toHaveBeenCalledTimes(1)
  })

  it('sends one delete request and one navigation on a double confirmation', async () => {
    const deletion = deferred<void>()
    mocks.deleteCalculation.mockReturnValueOnce(deletion.promise)
    const wrapper = mount(End, {
      global: { stubs: { B24Button: ButtonStub, B24Modal: ModalStub, Transition: false } },
    })
    await flushPromises()

    await wrapper.findAll('button').find(button => button.text().includes('Не сохранять расчёт'))!.trigger('click')
    await flushPromises()
    const confirmButtons = [...document.body.querySelectorAll('button')]
      .filter(button => button.textContent?.includes('Да, удалить'))
    const confirmButton = confirmButtons[confirmButtons.length - 1]!
    confirmButton.click()
    confirmButton.click()
    await vi.waitFor(() => expect(mocks.deleteCalculation).toHaveBeenCalledTimes(1))
    deletion.resolve()
    await flushPromises()

    expect(mocks.navigateToProductRows).toHaveBeenCalledTimes(1)
  })
})
