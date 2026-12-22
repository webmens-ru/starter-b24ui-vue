import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { defineComponent, h } from 'vue'
import { provideWicketDrawingPreview, useWicketDrawingCalculation } from '../drawing/wicketDrawingPreview'
import { beforeEach, expect, it, vi } from 'vitest'
import { getFenceGapOptions, saveWicketData } from '../../../app/api/wicket'
import { useCalculation } from '../../../composables/useCalculation'
import T3FenceLaying from './T3FenceLaying.vue'

vi.mock('../../../app/api/wicket', async importOriginal => ({
  ...(await importOriginal<typeof import('../../../app/api/wicket')>()),
  getFenceGapOptions: vi.fn(),
  saveWicketData: vi.fn(),
}))
beforeEach(() => {
  sessionStorage.clear()
  setActivePinia(createPinia())
  const calc = useCalculation()
  calc.reset()
  calc.modelId.value = '3'
  calc.orderId.value = calc.number.value = 42
  calc.productRowId.value = 7
  calc.idFacade.value = 100
  calc.idYard.value = 101
  calc.thicknessFacade.value = '100'
  calc.thicknessYard.value = '120'
  vi.mocked(saveWicketData).mockReset().mockResolvedValue(undefined as never)
  vi.mocked(getFenceGapOptions).mockImplementation(async payload => [
    { id: 17, gapMm: 28, label: 'Любая подпись', quantity: payload.side === 'yard' ? 7 : 8 },
    { id: 91, gapMm: 0, label: 'Другая подпись', quantity: 10 },
  ])
})
function page() {
  return mount(T3FenceLaying, { global: { stubs: {
    B24Button: { props: ['label', 'disabled'], template: '<button :disabled="disabled">{{ label }}</button>' },
  } } })
}
it('loads facade laying options while the cover strip still needs confirmation', async () => {
  const calc = useCalculation()
  calc.coverStripDrafts.value = [{ materialItemId: 5, parameters: [{ attributeId: 1, colorId: 2 }], requiresColorConfirmation: true }]
  expect(() => calc.getFullSavePayload()).toThrow('Проверьте каждый нащельник')
  const wrapper = page()
  await flushPromises()
  expect(getFenceGapOptions).toHaveBeenLastCalledWith(expect.objectContaining({
    orderId: 42, productRowId: 7, idFacade: 100, widthFenceFacade: '100', side: 'facade', includeButt: true,
  }))
  expect(vi.mocked(getFenceGapOptions).mock.lastCall?.[0]).not.toHaveProperty('coverStrips')
  expect(wrapper.text()).not.toContain('Не удалось загрузить варианты укладки')
})

it('restores physical gap despite renamed labels and new option IDs', async () => {
  const calc = useCalculation()
  calc.gapId.value = 1
  calc.gapName.value = 28
  const wrapper = page()
  await flushPromises()
  expect(wrapper.get('[data-testid="type3-gap-select"]').element).toHaveProperty('value', '17')
  expect(calc.gapId.value).toBe(17)
  expect(calc.numberOfSticks.value).toBe(8)
  expect(saveWicketData).not.toHaveBeenCalled()
})
it('previews the selected gap on both sides without saving the step', async () => {
  const calc = useCalculation()
  calc.fillSide.value = 2
  const Drawing = defineComponent({
    setup() {
      const drawing = useWicketDrawingCalculation()
      return () => h('output', [drawing.gapName.value, drawing.gapYardMm.value, drawing.numberOfSticks.value].join())
    },
  })
  const wrapper = mount(defineComponent({
    setup() {
      provideWicketDrawingPreview()
      return () => [h(T3FenceLaying), h(Drawing)]
    },
  }), { global: { stubs: {
    B24Button: { props: ['label', 'disabled'], template: '<button :disabled="disabled">{{ label }}</button>' },
  } } })
  await flushPromises()
  expect(wrapper.get('output').text()).toBe(',,')
  await wrapper.get('[data-testid="laying-gap"]').setValue()
  await wrapper.get('[data-testid="type3-gap-select"]').setValue('17')
  expect(wrapper.get('output').text()).toBe('28,28,8')
  expect(calc.gapName.value).toBeNull()
  expect(calc.gapYardMm.value).toBeNull()
  expect(saveWicketData).not.toHaveBeenCalled()
  wrapper.unmount()
})
it('saves butt as zero without using the option caption', async () => {
  const wrapper = page()
  await flushPromises()
  await wrapper.get('[data-testid="laying-butt"]').setValue()
  await flushPromises()
  expect(await wrapper.vm.validateBeforeLeave()).toBe(true)
  expect(useCalculation().gapName.value).toBe(0)
  expect(saveWicketData).toHaveBeenCalledWith(expect.objectContaining({ layingFacadeCode: 'butt', gapName: 0, numberOfSticks: 10 }))
})
it('copies facade gap and saves the shifted server count for the equal-width yard', async () => {
  const calc = useCalculation()
  calc.thicknessYard.value = '100'
  const wrapper = page()
  await flushPromises()
  await wrapper.get('[data-testid="laying-gap"]').setValue()
  await wrapper.get('[data-testid="type3-gap-select"]').setValue('17')
  await flushPromises()
  expect(await wrapper.vm.validateBeforeLeave()).toBe(true)
  expect(calc.gapName.value).toBe(28)
  expect(calc.gapYardMm.value).toBe(28)
  expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ gapName: 28, layingYardCode: 'gap', gapYardMm: 28, numberOfSticksYard: 7 }))
})
it('clears a different-width yard when choosing a facade gap', async () => {
  const calc = useCalculation()
  const wrapper = page()
  await flushPromises()
  await wrapper.get('[data-testid="laying-gap"]').setValue()
  await wrapper.get('[data-testid="type3-gap-select"]').setValue('17')
  await flushPromises()
  expect(await wrapper.vm.validateBeforeLeave()).toBe(true)
  expect(calc.idYard.value).toBe('')
  expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ idYard: null, gapName: 28, layingYardCode: 'gap', gapYardMm: 28 }))
})
it('blocks next after failed save and allows retry', async () => {
  const wrapper = page()
  await flushPromises()
  vi.mocked(saveWicketData).mockRejectedValueOnce(new Error('network'))
  await wrapper.get('[data-testid="laying-butt"]').setValue()
  await flushPromises()
  expect(saveWicketData).not.toHaveBeenCalled()
  expect(await wrapper.vm.validateBeforeLeave()).toBe(false)
  expect(wrapper.text()).toContain('Не удалось сохранить')
  expect(wrapper.emitted('next')).toBeUndefined()
  await wrapper.findAll('button').find(button => button.text() === 'Далее')!.trigger('click')
  await flushPromises()
  expect(wrapper.emitted('next')).toHaveLength(1)
})
it('includes independent laying fields in a full Type3 save and clears them on reset', () => {
  const calc = useCalculation()
  calc.layingFacadeCode.value = 'butt'
  calc.gapName.value = 0
  calc.layingYardCode.value = 'gap'
  calc.gapYardMm.value = 28
  calc.numberOfSticksYard.value = 6
  expect(calc.getFullSavePayload()).toMatchObject({ layingFacadeCode: 'butt', layingYardCode: 'gap', gapYardMm: 28, numberOfSticksYard: 6 })
  calc.reset()
  expect(calc.layingFacadeCode.value).toBeNull()
  expect(calc.layingYardCode.value).toBeNull()
  expect(calc.gapYardMm.value).toBeNull()
})
it('blocks leaving an incomplete laying selection but allows the Back button', async () => {
  const wrapper = page()
  await flushPromises()
  await wrapper.get('[data-testid="laying-gap"]').setValue()
  expect(await wrapper.vm.validateBeforeLeave()).toBe(false)
  await wrapper.findAll('button').find(button => button.text() === 'Назад')!.trigger('click')
  expect(wrapper.emitted('back')).toHaveLength(1)
  expect(await wrapper.vm.validateBeforeLeave('back')).toBe(true)
})
it('does not apply a late save to another opened calculation', async () => {
  let finish!: (value: never) => void
  vi.mocked(saveWicketData).mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  const wrapper = page()
  await flushPromises()
  await wrapper.get('[data-testid="laying-butt"]').setValue()
  const pending = wrapper.vm.validateBeforeLeave()
  await flushPromises()
  wrapper.unmount()
  const calc = useCalculation()
  calc.reset()
  calc.orderId.value = 43
  calc.productRowId.value = 8
  finish(undefined as never)
  await pending
  await flushPromises()
  expect(calc.gapName.value).toBeNull()
  expect(calc.layingFacadeCode.value).toBeNull()
})

it('changes both sides to butt and retains different-width yard material', async () => {
  const calc = useCalculation()
  calc.gapName.value = 28
  calc.numberOfSticks.value = 8
  const wrapper = page()
  await flushPromises()
  await wrapper.get('[data-testid="laying-butt"]').setValue()
  await flushPromises()
  expect(await wrapper.vm.validateBeforeLeave()).toBe(true)
  expect(calc.gapName.value).toBe(0)
  expect(calc.gapYardMm.value).toBe(0)
  expect(calc.layingYardCode.value).toBe('butt')
  expect(calc.idYard.value).toBe(101)
  expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ gapName: 0, gapYardMm: 0, layingYardCode: 'butt' }))
})

it('requires an explicit logical side for single butt trim and saves it', async () => {
  const calc = useCalculation()
  calc.raspolozheniyePolotna.value = 'vertical'
  vi.mocked(getFenceGapOptions).mockResolvedValue([{ id: 91, gapMm: 0, label: 'Переименовано', quantity: 10,
    buttTrim: { mode: 'single', widthMm: 45, quantity: 1, requiresSide: true } }])
  const wrapper = page()
  await flushPromises()
  await wrapper.get('[data-testid="laying-butt"]').setValue()
  expect(saveWicketData).not.toHaveBeenCalled()
  expect(await (wrapper.vm as unknown as { validateBeforeLeave: () => Promise<boolean> }).validateBeforeLeave()).toBe(false)
  await wrapper.get('[data-testid="butt-side-lock"]').setValue()
  await flushPromises()
  expect(await wrapper.vm.validateBeforeLeave()).toBe(true)
  expect(saveWicketData).toHaveBeenCalledWith(expect.objectContaining({ facadeButtTrimCode: 'single', facadeButtTrimSide: 'lock' }))
  expect(calc.facadeButtTrim.value).toMatchObject({ mode: 'single', widthMm: 45 })
})

it('shows unavailable butt layout and refuses to advance', async () => {
  vi.mocked(getFenceGapOptions).mockResolvedValue([{ id: 91, gapMm: 0, label: 'Встык', quantity: 10,
    buttTrim: { mode: 'unavailable', widthMm: null, quantity: 0, requiresSide: false } }])
  const wrapper = page()
  await flushPromises()
  await wrapper.get('[data-testid="laying-butt"]').setValue()
  expect(wrapper.get('[role="alert"]').text()).toContain('недоступна')
  expect(saveWicketData).not.toHaveBeenCalled()
})

it('uses top and bottom sides for horizontal filling', async () => {
  useCalculation().raspolozheniyePolotna.value = 'horizontal'
  vi.mocked(getFenceGapOptions).mockResolvedValue([{ id: 91, gapMm: 0, label: 'Любой текст', quantity: 10,
    buttTrim: { mode: 'single', widthMm: 45, quantity: 1, requiresSide: true } }])
  const wrapper = page()
  await flushPromises()
  await wrapper.get('[data-testid="laying-butt"]').setValue()
  expect(wrapper.find('[data-testid="butt-side-lock"]').exists()).toBe(false)
  await wrapper.get('[data-testid="butt-side-top"]').setValue()
  await flushPromises()
  expect(await wrapper.vm.validateBeforeLeave()).toBe(true)
  expect(saveWicketData).toHaveBeenCalledWith(expect.objectContaining({ facadeButtTrimSide: 'top' }))
})

it('keeps historical butt quantity and null code until the step is selected again', async () => {
  const calc = useCalculation()
  calc.gapName.value = 0
  calc.layingFacadeCode.value = 'butt'
  calc.numberOfSticks.value = 9
  vi.mocked(getFenceGapOptions).mockResolvedValue([{ id: 91, gapMm: 0, label: 'Любой текст', quantity: 10,
    buttTrim: { mode: 'both', widthMm: 45, quantity: 2, requiresSide: false } }])
  const wrapper = page()
  await flushPromises()
  expect(calc.numberOfSticks.value).toBe(9)
  expect(calc.facadeButtTrimCode.value).toBeNull()
  expect(saveWicketData).not.toHaveBeenCalled()
  await wrapper.get('[data-testid="laying-butt"]').trigger('change')
  await flushPromises()
  expect(await wrapper.vm.validateBeforeLeave()).toBe(true)
  expect(calc.facadeButtTrimCode.value).toBe('both')
  expect(calc.numberOfSticks.value).toBe(10)
})

it('preserves ready layers when restoring and saving unchanged laying, and on a rejected confirmation', async () => {
  const calc = useCalculation()
  calc.gapName.value = 28
  calc.layingFacadeCode.value = 'gap'
  calc.fillingFacadeReady.value = calc.fillingYardReady.value = true
  const wrapper = page()
  await flushPromises()
  expect(calc.fillingFacadeReady.value).toBe(true)
  expect(await wrapper.vm.validateBeforeLeave()).toBe(true)
  expect(calc.fillingFacadeReady.value).toBe(true)
  expect(calc.fillingYardReady.value).toBe(true)
  vi.mocked(saveWicketData).mockRejectedValueOnce(new Error('network'))
  await wrapper.get('[data-testid="laying-butt"]').setValue()
  await flushPromises()
  expect(await wrapper.vm.validateBeforeLeave()).toBe(false)
  expect(calc.fillingFacadeReady.value).toBe(true)
  expect(calc.fillingYardReady.value).toBe(true)
})

it('sends new geometry while retaining the confirmed fields until acknowledgement', async () => {
  const calc = useCalculation()
  const wrapper = page(); await flushPromises()
  let atAcknowledgement: unknown
  vi.mocked(saveWicketData).mockImplementationOnce(async payload => {
    atAcknowledgement = [payload.gapName, payload.layingFacadeCode, payload.numberOfSticks, calc.gapName.value]
    calc.beginCoverStripMutation()({ lockVersion: 3, fillingFacadeReady: true, fillingYardReady: false })
    return undefined as never
  })
  await wrapper.get('[data-testid="laying-butt"]').setValue(); await flushPromises()
  expect(saveWicketData).not.toHaveBeenCalled()
  const previousGap = calc.gapName.value
  expect(await wrapper.vm.validateBeforeLeave()).toBe(true)
  expect(atAcknowledgement).toEqual([0, 'butt', 10, previousGap])
  expect(calc.gapName.value).toBe(0)
  expect(calc.fillingFacadeReady.value).toBe(true)
})

it('clears orphan yard appearance before saving facade gap 71 with no yard material', async () => {
  const c = useCalculation()
  c.idYard.value = ''
  c.colorFacadeId.value = 84
  c.colorYardId.value = 24
  c.manufacturerYardId.value = 4
  c.fenceEdgeYardId.value = 7
  vi.mocked(getFenceGapOptions).mockResolvedValue([{ id: 2, gapMm: 71, label: '71 мм — 4 шт.', quantity: 4 }])
  vi.mocked(saveWicketData).mockImplementation(async payload => {
    if (payload.colorYardId === 24) throw new Error('fenceColorYardId: invalid yard palette')
    return undefined as never
  })
  const w = page()
  await flushPromises()
  await w.get('[data-testid="laying-gap"]').setValue()
  await w.get('[data-testid="type3-gap-select"]').setValue('2')
  await flushPromises()
  expect(await w.vm.validateBeforeLeave()).toBe(true)
  expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ gapName: 71, numberOfSticks: 4, colorFacadeId: 84, colorYardId: null, manufacturerYardId: null, fenceEdgeYardId: null }))
  expect(c.colorYardId.value).toBeNull()
  expect(c.fenceEdgeYardId.value).toBeNull()
  expect(w.text()).not.toContain('Не удалось сохранить')
})

it('preserves appearance IDs for a compatible selected yard material', async () => {
  const c = useCalculation()
  c.thicknessYard.value = '100'
  c.colorYardId.value = 24
  c.manufacturerYardId.value = 4
  c.fenceEdgeYardId.value = 7
  const w = page()
  await flushPromises()
  await w.get('[data-testid="laying-gap"]').setValue()
  await w.get('[data-testid="type3-gap-select"]').setValue('17')
  await flushPromises()
  expect(await w.vm.validateBeforeLeave()).toBe(true)
  expect(c.colorYardId.value).toBe(24)
  expect(c.manufacturerYardId.value).toBe(4)
  expect(c.fenceEdgeYardId.value).toBe(7)
})

it('copies the exact facade material and defaults its appearance for double-sided gap laying', async () => {
  const c = useCalculation()
  c.fillSide.value = 2
  c.colorFacadeId.value = 84
  c.materialFacade.value = 'Новый материал фасада'
  c.fenceEdgeFacadeId.value = 7
  const w = page()
  await flushPromises()
  await w.get('[data-testid="laying-gap"]').setValue()
  await w.get('[data-testid="type3-gap-select"]').setValue('17')
  await flushPromises()
  expect(await w.vm.validateBeforeLeave()).toBe(true)
  expect(c.idYard.value).toBe(c.idFacade.value)
  expect(c.colorYardId.value).toBe(84)
  expect(c.data.value.find(block => block.blockCode === 'fillingYard')?.params.some(param => param.paramCode === 'material' && param.value === 'Новый материал фасада')).toBe(true)
  expect(c.fenceEdgeYardId.value).toBe(7)
  c.colorYardId.value = 24
  c.fenceEdgeYardId.value = 8
  await w.vm.validateBeforeLeave()
  expect(c.colorYardId.value).toBe(24)
  expect(c.fenceEdgeYardId.value).toBe(8)
})
