import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'

const priceDealer = ref<string | number>('')
const priceRetail = ref<string | number>('')
vi.mock('../composables/useCalculation', () => ({
  useCalculation: () => ({ priceDealer, priceRetail }),
}))
import PricePanel from './PricePanel.vue'

describe('PricePanel', () => {
  beforeEach(() => { priceDealer.value = ''; priceRetail.value = '' })

  it('hides the calculation action with the prices and restores it when expanded', async () => {
    const wrapper = mount(PricePanel, { attachTo: document.body, slots: { actions: '<button data-test="calculate">Рассчитать</button>' } })
    expect(wrapper.get('[data-test="calculate"]').isVisible()).toBe(true)
    await wrapper.get('[aria-controls="price-panel-content"]').trigger('click')
    expect(wrapper.get('dl').isVisible()).toBe(false)
    expect(wrapper.get('[data-test="calculate"]').isVisible()).toBe(false)
    await wrapper.get('[aria-controls="price-panel-content"]').trigger('click')
    expect(wrapper.get('dl').isVisible()).toBe(true)
    expect(wrapper.get('[data-test="calculate"]').isVisible()).toBe(true)
    wrapper.unmount()
  })

  it('shows dashes when prices are unavailable and updates with calculation results', async () => {
    const wrapper = mount(PricePanel)
    expect(wrapper.findAll('dd').map(cell => cell.text())).toEqual(['—', '—'])
    priceDealer.value = 0
    priceRetail.value = '150'
    await nextTick()
    expect(wrapper.findAll('dd').map(cell => cell.text())).toEqual(['0', '150'])
    priceDealer.value = ''
    priceRetail.value = ''
    await nextTick()
    expect(wrapper.findAll('dd').map(cell => cell.text())).toEqual(['—', '—'])
    wrapper.unmount()
  })
})
