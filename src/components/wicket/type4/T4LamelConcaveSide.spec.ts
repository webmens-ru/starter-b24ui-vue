import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { saveWicketData } from '../../../app/api/wicket'
import { useCalculation } from '../../../composables/useCalculation'
import Step from './T4LamelConcaveSide.vue'

vi.mock('../../../app/api/wicket', async original => ({
  ...(await original<typeof import('../../../app/api/wicket')>()),
  saveWicketData: vi.fn(),
}))

it('defaults to street and saves yard before continuing, with retry on failure', async () => {
  setActivePinia(createPinia())
  const calc = useCalculation()
  calc.orderId.value = 11
  calc.productRowId.value = 12
  calc.modelId.value = '4'
  const wrapper = mount(Step, { global: { stubs: {
    B24Button: { props: ['label', 'disabled'], template: '<button :disabled="disabled">{{ label }}</button>' },
  } } })
  expect(wrapper.get('[aria-pressed="true"]').text()).toBe('На улицу')
  await wrapper.get('[aria-pressed="false"]').trigger('click')
  expect(wrapper.get('[aria-pressed="true"]').text()).toBe('Во двор')

  const next = wrapper.findAll('button').find(button => button.text() === 'Далее')!
  vi.mocked(saveWicketData).mockRejectedValueOnce(new Error('offline'))
  await next.trigger('click')
  await flushPromises()
  expect(wrapper.get('[role="alert"]').text()).toContain('Не удалось сохранить')
  expect(wrapper.emitted('next')).toBeUndefined()
  expect(calc.lamelConcaveSide.value).toBe('street')

  vi.mocked(saveWicketData).mockResolvedValueOnce({} as never)
  await next.trigger('click')
  await flushPromises()
  expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({
    orderId: 11, productRowId: 12, lamelConcaveSide: 'yard',
  }))
  expect(calc.lamelConcaveSide.value).toBe('yard')
  expect(wrapper.emitted('next')).toHaveLength(1)
})
