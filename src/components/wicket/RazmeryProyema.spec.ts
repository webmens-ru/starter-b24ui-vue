import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import RazmeryProyema from './RazmeryProyema.vue'
import { saveWicketData } from '../../app/api/wicket'
import { useCalculation } from '../../composables/useCalculation'

vi.mock('../../app/api/wicket', () => ({
  saveWicketData: vi.fn().mockResolvedValue(undefined),
  recalculate: vi.fn(),
}))

beforeEach(() => sessionStorage.clear())

function mountComponent() {
  return mount(RazmeryProyema)
}

async function validateBeforeLeave(wrapper: VueWrapper): Promise<boolean> {
  return await (wrapper.vm as unknown as {
    validateBeforeLeave: () => boolean | Promise<boolean>
  }).validateBeforeLeave()
}

function getNextButton(wrapper: ReturnType<typeof mountComponent>) {
  const button = wrapper.findAll('button').find(candidate => candidate.text() === 'Далее')
  if (!button) {
    throw new Error('Кнопка «Далее» не найдена')
  }
  return button
}

async function fillValidOpening(wrapper: ReturnType<typeof mountComponent>) {
  await wrapper.get('#width').setValue('1000')
  await wrapper.get('#height').setValue('2000')
  await wrapper.get('#clearance').setValue('50')
}

describe('RazmeryProyema', () => {
  it('keeps opening edits local until Next and restores them on remount', async () => {
    const wrapper = mountComponent()
    await flushPromises()
    expect(saveWicketData).not.toHaveBeenCalled()
    await fillValidOpening(wrapper)
    await wrapper.get('#opening-note').setValue('Черновик проёма')
    wrapper.unmount()

    const reopened = mountComponent()
    await flushPromises()
    expect(reopened.get<HTMLTextAreaElement>('#opening-note').element.value).toBe('Черновик проёма')
    expect(saveWicketData).not.toHaveBeenCalled()
    await getNextButton(reopened).trigger('click')
    await flushPromises()
    expect(saveWicketData).toHaveBeenCalledTimes(1)
    expect(reopened.emitted('next')).toHaveLength(1)
    reopened.unmount()
  })

  it('restores, saves and clears the opening note independently of geometry', async () => {
    const calc = useCalculation()
    calc.loadFromApi({ orderId: 42, productRowId: 7, modelId: '3', widthProyema: '1000',
      heightProyema: '2000', clearanceProyema: '50', openingNote: 'Существующее примечание' })
    const wrapper = mountComponent()
    await flushPromises()
    const field = wrapper.get<HTMLTextAreaElement>('#opening-note')
    expect(field.element.value).toBe('Существующее примечание')
    await field.setValue('  Проверить уровень\nперед монтажом  ')
    expect(await validateBeforeLeave(wrapper)).toBe(true)
    const request = vi.mocked(saveWicketData).mock.lastCall?.[0]
    expect(request?.openingNote).toBe('Проверить уровень\nперед монтажом')
    expect(calc.fillingNeedsRecalculation.value).toBe(false)
    expect(calc.data.value.find(block => block.blockCode === 'opening')?.params).toContainEqual(
      expect.objectContaining({ paramCode: 'openingNote', value: 'Проверить уровень\nперед монтажом' }),
    )
    await field.setValue('')
    expect(await validateBeforeLeave(wrapper)).toBe(true)
    expect(vi.mocked(saveWicketData).mock.lastCall?.[0].openingNote).toBeNull()
    wrapper.unmount()
  })

  it('displays saved fractional dimensions as whole millimeters and keeps their exact values on save', async () => {
    const calc = useCalculation()
    calc.loadFromApi({ orderId: 42, productRowId: 7, modelId: '3', widthProyema: '1000.4',
      heightProyema: '2000.6', clearanceProyema: '50.2' })
    const wrapper = mountComponent()
    await flushPromises()
    expect(wrapper.get<HTMLInputElement>('#width').element.value).toBe('1000')
    expect(wrapper.get<HTMLInputElement>('#height').element.value).toBe('2001')
    await wrapper.get('#clearance').setValue('55')
    expect(await validateBeforeLeave(wrapper)).toBe(true)
    expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({
      widthProyema: '1000.4', heightProyema: '2000.6', clearanceProyema: '55',
    }))
    wrapper.unmount()
  })

  it('rejects a newly entered fractional millimeter value', async () => {
    const wrapper = mountComponent()
    await fillValidOpening(wrapper)
    await wrapper.get('#width').setValue('1000.4')
    expect(await validateBeforeLeave(wrapper)).toBe(false)
    expect(saveWicketData).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Введите целое число в миллиметрах')
    wrapper.unmount()
  })

  it('rejects height 1499 before saving and accepts 1500', async () => {
    const wrapper = mountComponent()
    await flushPromises()
    await fillValidOpening(wrapper)
    await wrapper.get('#height').setValue('1499')
    vi.mocked(saveWicketData).mockClear()
    expect(await validateBeforeLeave(wrapper)).toBe(false)
    expect(saveWicketData).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('От 1500 до 2500 мм')
    await wrapper.get('#height').setValue('1500')
    expect(await validateBeforeLeave(wrapper)).toBe(true)
    wrapper.unmount()
  })
  beforeEach(() => {
    setActivePinia(createPinia())
    const calc = useCalculation()
    calc.reset()
    calc.orderId.value = 42
    calc.productRowId.value = 7
    calc.modelId.value = '1'
    vi.clearAllMocks()
  })

  it.each([
    ['width', '1201', 'От 700 до 1200 мм'],
    ['height', '2501', 'От 1500 до 2500 мм'],
  ])('блокирует переход при превышении максимума поля %s', async (field, value, message) => {
    const wrapper = mountComponent()
    await flushPromises()
    await fillValidOpening(wrapper)
    await wrapper.get(`#${field}`).setValue(value)
    await getNextButton(wrapper).trigger('click')
    await flushPromises()

    expect(wrapper.emitted('next')).toBeUndefined()
    expect(wrapper.text()).toContain(message)
  })

  it('принимает максимальные ширину 1200 мм и высоту 2500 мм', async () => {
    const wrapper = mountComponent()
    await flushPromises()
    expect(wrapper.get('#width').attributes('placeholder')).toBe('Введите ширину (700–1200)')
    expect(wrapper.get('#height').attributes('placeholder')).toBe('Введите высоту (1500–2500)')
    await wrapper.get('#width').setValue('1200')
    await wrapper.get('#height').setValue('2500')
    await wrapper.get('#clearance').setValue('50')
    await getNextButton(wrapper).trigger('click')
    await flushPromises()

    expect(wrapper.emitted('next')).toHaveLength(1)
  })

  it('rejects an out-of-range opening through the exposed guard', async () => {
    const wrapper = mountComponent()
    await flushPromises()
    await fillValidOpening(wrapper)
    await wrapper.get('#width').setValue('699')
    vi.mocked(saveWicketData).mockClear()

    expect(await validateBeforeLeave(wrapper)).toBe(false)
    expect(wrapper.text()).toContain('От 700 до 1200 мм')
    expect(saveWicketData).not.toHaveBeenCalled()
  })

  it('accepts 700x1500 with valid clearance and saves before leaving', async () => {
    const wrapper = mountComponent()
    await flushPromises()
    await wrapper.get('#width').setValue('700')
    await wrapper.get('#height').setValue('1500')
    await wrapper.get('#clearance').setValue('10')
    vi.mocked(saveWicketData).mockClear()

    expect(await validateBeforeLeave(wrapper)).toBe(true)
    expect(saveWicketData).toHaveBeenCalledTimes(1)
  })

  it('allows only one Next attempt while saving and rejects an overlapping guard call', async () => {
    const wrapper = mountComponent()
    await flushPromises()
    await wrapper.get('#width').setValue('700')
    await wrapper.get('#height').setValue('1500')
    await wrapper.get('#clearance').setValue('10')
    vi.mocked(saveWicketData).mockClear()
    let finishSave!: (response: { lockVersion: number }) => void
    vi.mocked(saveWicketData).mockImplementationOnce(() => new Promise(resolve => {
      finishSave = resolve
    }))

    await getNextButton(wrapper).trigger('click')
    await getNextButton(wrapper).trigger('click')
    expect(await validateBeforeLeave(wrapper)).toBe(false)
    expect(saveWicketData).toHaveBeenCalledTimes(1)
    expect(wrapper.emitted('next')).toBeUndefined()

    finishSave({ lockVersion: 1 })
    await flushPromises()
    expect(wrapper.emitted('next')).toHaveLength(1)
  })
})

it('keeps confirmed type3 geometry and laying until the save succeeds', async () => {
  setActivePinia(createPinia())
  const calc = useCalculation()
  calc.reset()
  calc.orderId.value = 42
  calc.productRowId.value = 7
  calc.modelId.value = '3'
  calc.widthProyema.value = '1000'
  calc.heightProyema.value = '2000'
  calc.clearanceProyema.value = '50'
  calc.fillSide.value = 1
  calc.idFacade.value = 22
  calc.gapId.value = 17
  calc.numberOfSticks.value = 9
  const wrapper = mountComponent()
  await flushPromises()
  expect(calc.fillingNeedsRecalculation.value).toBe(false)
  await wrapper.get('#width').setValue('1100')
  expect(calc.fillingNeedsRecalculation.value).toBe(false)
  expect(calc.gapId.value).toBe(17)
  vi.mocked(saveWicketData).mockRejectedValueOnce(new Error('offline'))
  expect(await validateBeforeLeave(wrapper)).toBe(false)
  expect(calc.widthProyema.value).toBe('1000')
  expect(calc.gapId.value).toBe(17)
  expect(await validateBeforeLeave(wrapper)).toBe(true)
  expect(vi.mocked(saveWicketData).mock.lastCall?.[0]).toMatchObject({ gapId: null, numberOfSticks: null, facadeButtTrimSide: null, yardButtTrimSide: null, yardTrimCode: null })
  expect(calc.gapId.value).toBeNull()
  expect(calc.idFacade.value).toBe(22)
  wrapper.unmount()
})

it.each(['width', 'height', 'clearance'])('keeps type3 laying on canonical same-value %s and opening condition saves', async field => {
  setActivePinia(createPinia())
  const calc = useCalculation()
  calc.reset()
  calc.orderId.value = 42
  calc.productRowId.value = 7
  calc.modelId.value = '3'
  calc.widthProyema.value = '1000'
  calc.heightProyema.value = '2000'
  calc.clearanceProyema.value = '50'
  calc.fillSide.value = 1
  calc.idFacade.value = 22
  calc.gapId.value = 17
  const wrapper = mountComponent()
  await flushPromises()
  const input = wrapper.get(`#${field}`)
  await input.setValue(`0${(input.element as HTMLInputElement).value}`)
  await wrapper.get('input[type="radio"][value="Не готов"]').setValue()
  await flushPromises()
  expect(await validateBeforeLeave(wrapper)).toBe(true)
  expect(calc.fillingNeedsRecalculation.value).toBe(false)
  expect(calc.gapId.value).toBe(17)
  expect(vi.mocked(saveWicketData).mock.lastCall?.[0]).not.toHaveProperty('gapId')
  wrapper.unmount()
})
