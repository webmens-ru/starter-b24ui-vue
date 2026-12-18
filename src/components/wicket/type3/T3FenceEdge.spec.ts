import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, expect, it, vi } from 'vitest'
import { saveWicketData } from '../../../app/api/wicket'
import { useCalculation } from '../../../composables/useCalculation'
import Edge from './T3FenceEdge.vue'
vi.mock('../../../app/api/wicket', async original => ({ ...(await original<typeof import('../../../app/api/wicket')>()), saveWicketData: vi.fn() }))
const ColorSelectMenu = {
  props: ['items', 'modelValue', 'disabled'],
  emits: ['update:modelValue'],
  template: `<select :value="modelValue ?? ''" :disabled="disabled" @change="$emit('update:modelValue', Number($event.target.value))">
    <option value="" disabled>Не выбран</option>
    <option v-for="item in items" :key="item.id" :value="item.id" :disabled="item.disabled">{{ item.label }}</option>
  </select>`,
}
function page(side: 'facade' | 'yard', embedded = false) {
  return mount(Edge, { props: { side, embedded }, global: { stubs: { ColorSelectMenu, B24Button: {
    props: ['label', 'disabled'], template: '<button :disabled="disabled">{{ label }}</button>',
  } } } })
}
beforeEach(() => {
  sessionStorage.clear()
  setActivePinia(createPinia())
  const c = useCalculation(); c.reset()
  c.orderId.value = 42; c.productRowId.value = 7; c.modelId.value = '3'; c.raspolozheniyePolotna.value = 'vertical'
  c.idFacade.value = '21'; c.idYard.value = '22'
  c.fenceEdgeOptions.value = [{ id: 7, name: 'Любое имя', isHorizontal: 0, isVertical: 1, maskFile: '/mask.svg', materialIds: [21, 22] }, { id: 8, name: 'Второй', isHorizontal: 1, isVertical: 0, maskFile: null, materialIds: [21, 22] }]
  vi.mocked(saveWicketData).mockReset().mockResolvedValue({ lockVersion: 3 })
})
it.each(['facade', 'yard'] as const)('filters and saves %s by ID without selecting a default', async side => {
  const w = page(side)
  expect(w.findAll('option:not(:disabled)')).toHaveLength(1)
  expect((w.get('select').element as HTMLSelectElement).value).toBe('')
  const next = w.findAll('button').find(b => b.text() === 'Далее')!
  await next.trigger('click'); await flushPromises()
  expect(saveWicketData).not.toHaveBeenCalled()
  await w.get('select').setValue('7'); await flushPromises()
  await next.trigger('click'); await flushPromises()
  expect(saveWicketData).toHaveBeenCalledWith(expect.objectContaining({ [side === 'yard' ? 'fenceEdgeYardId' : 'fenceEdgeFacadeId']: 7 }))
  expect(w.emitted('next')).toHaveLength(1)
})
it('keeps saved choice after failed persistence and filters horizontal options', async () => {
  const c = useCalculation(); c.raspolozheniyePolotna.value = 'horizontal'
  c.fenceEdgeFacadeId.value = 7
  const w = page('facade')
  expect(w.text()).toContain('Второй')
  expect(w.text()).not.toContain('Любое имя')
  vi.mocked(saveWicketData).mockRejectedValueOnce(new Error('network'))
  await w.get('select').setValue('8'); await flushPromises()
  expect(saveWicketData).not.toHaveBeenCalled()
  await w.findAll('button').find(b => b.text() === 'Далее')!.trigger('click'); await flushPromises()
  expect(c.fenceEdgeFacadeId.value).toBe(7)
  expect(w.emitted('next')).toBeUndefined()
  expect(w.get('[role="alert"]').text()).toContain('Не удалось')
})
it('allows returning without a choice and does not save a confirmed selection twice', async () => {
  const w = page('facade')
  await w.findAll('button').find(b => b.text() === 'Назад')!.trigger('click')
  const step = w.vm as unknown as { validateBeforeLeave(direction?: 'back'): boolean | Promise<boolean> }
  expect(await step.validateBeforeLeave('back')).toBe(true)
  expect(saveWicketData).not.toHaveBeenCalled()
  await w.get('select').setValue('7'); await flushPromises()
  expect(await step.validateBeforeLeave()).toBe(true)
  expect(await step.validateBeforeLeave()).toBe(true)
  expect(saveWicketData).toHaveBeenCalledTimes(1)
})

it('filters independently by selected material and never treats equal widths as permission', () => {
  const c = useCalculation()
  c.fenceEdgeOptions.value = [
    { id: 7, name: 'Только фасад', isHorizontal: 1, isVertical: 1, maskFile: null, materialIds: [21] },
    { id: 8, name: 'Только двор', isHorizontal: 1, isVertical: 1, maskFile: null, materialIds: [22] },
    { id: 9, name: 'Без связей', isHorizontal: 1, isVertical: 1, maskFile: null, materialIds: [] },
  ]
  const facade = page('facade')
  const yard = page('yard')
  expect(facade.findAll('option:not(:disabled)')).toHaveLength(1)
  expect(facade.text()).toContain('Только фасад')
  expect(facade.text()).not.toContain('Только двор')
  expect(yard.findAll('option:not(:disabled)')).toHaveLength(1)
  expect(yard.text()).toContain('Только двор')
  expect(yard.text()).not.toContain('Только фасад')
})
it('permits keeping an unchanged historical edge even when no longer offered', async () => {
  const c = useCalculation()
  c.fenceEdgeFacadeId.value = 99
  const w = page('facade')
  await w.findAll('button').find(b => b.text() === 'Далее')!.trigger('click')
  await flushPromises()
  expect(w.emitted('next')).toHaveLength(1)
  expect(saveWicketData).not.toHaveBeenCalled()
})

it('does not offer edges until the orientation is selected', () => {
  useCalculation().raspolozheniyePolotna.value = ''
  expect(page('facade').findAll('option:not(:disabled)')).toHaveLength(0)
})

it('embeds without step navigation and follows material selection resets', async () => {
  const c = useCalculation()
  c.setActivePage('page2_facade_fence')
  const w = page('facade', true)
  expect(w.findAll('button')).toHaveLength(0)
  expect(w.text()).not.toContain('Фасад — край штакетника')
  await w.get('select').setValue('7'); await flushPromises()
  c.fenceEdgeFacadeId.value = null
  c.idFacade.value = '22'
  await flushPromises()
  expect((w.get('select').element as HTMLSelectElement).value).toBe('')
})
