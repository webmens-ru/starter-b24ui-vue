import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, expect, it, vi } from 'vitest'
import { useCalculation } from '../../composables/useCalculation'
import T5SpFacade from './type5/T5SpFacade.vue'
import T5SpYard from './type5/T5SpYard.vue'
import T7SpFacade from './type7/T7SpFacade.vue'
import T8SheetFacade from './type8/T8SheetFacade.vue'

const { catalog, save } = vi.hoisted(() => ({ catalog: vi.fn(), save: vi.fn() }))
vi.mock('../../app/api/wicket', async importOriginal => ({
  ...await importOriginal<typeof import('../../app/api/wicket')>(),
  getSpTable: catalog,
  getSheetTable: catalog,
  saveWicketData: save,
}))

const row = { id: 8, company: 'ВИК', material: 'Панель', color: 'RAL 8017', thickness: 0.5, width: 1000, typeOfCoating: 'Матовый' }

beforeEach(() => {
  sessionStorage.clear()
  setActivePinia(createPinia())
  const calc = useCalculation()
  calc.reset()
  calc.orderId.value = 42
  calc.productRowId.value = 70
  save.mockClear()
  catalog.mockResolvedValue({
    table: [row],
    pagination: { page: 1, pageSize: 100, pageCount: 1, totalCount: 1 },
  })
})

it.each([
  ['тип 5, фасад', T5SpFacade, 'Facade', '5'],
  ['тип 5, двор', T5SpYard, 'Yard', '5'],
  ['тип 7', T7SpFacade, 'Facade', '7'],
  ['тип 8', T8SheetFacade, 'Facade', '8'],
] as const)('%s shows the catalog color immediately below the selected row', async (_title, component, side, modelId) => {
  useCalculation().modelId.value = modelId
  const Button = { props: ['label'], template: '<button>{{ label }}</button>' }
  const wrapper = mount(component, { global: { stubs: { B24Modal: true, Modal: true, B24Button: Button, Button, MaterialFilterMenu: true } } })
  await flushPromises()
  expect(wrapper.find('tbody input[readonly]').exists()).toBe(false)

  const rowCheckbox = wrapper.get('tbody input[type="checkbox"]')
  await rowCheckbox.setValue(true)
  await flushPromises()
  const colorField = wrapper.get<HTMLInputElement>('tbody input[readonly]')
  expect(colorField.element.closest('tr')).toBe(rowCheckbox.element.closest('tr')?.nextElementSibling)
  expect(colorField.element.closest('td')?.colSpan).toBe(wrapper.findAll('thead th').length)
  expect(colorField.classes()).toContain('w-full')
  expect(colorField.element.value).toBe('RAL 8017')
  expect(save).not.toHaveBeenCalled()

  await rowCheckbox.setValue(false)
  expect((rowCheckbox.element as HTMLInputElement).checked).toBe(true)
  expect(wrapper.find('tbody input[readonly]').exists()).toBe(true)
  await wrapper.findAll('button').find(button => button.text() === 'Далее')!.trigger('click')
  await flushPromises()
  expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ [`id${side}`]: row.id, [`color${side}`]: row.color }))
  expect(wrapper.emitted('next')).toHaveLength(1)
})
