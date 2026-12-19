import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { defineComponent } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getAdditionalPens, saveWicketData, recalculate } from '../../app/api/wicket'
import { useCalculation } from '../../composables/useCalculation'
import Pen from './Pen.vue'
import MaterialFilterMenu from './shared/MaterialFilterMenu.vue'
import ColorSelectMenu from './shared/ColorSelectMenu.vue'

vi.mock('../../app/api/wicket', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../app/api/wicket')>()
  return {
    ...actual,
    getAdditionalPens: vi.fn(),
    saveWicketData: vi.fn(async () => undefined),
    recalculate: vi.fn(),
  }
})

const SelectStub = defineComponent({
  name: 'B24SelectMenu',
  props: ['modelValue', 'items'],
  emits: ['update:modelValue'],
  template: '<div data-testid="color-select"><slot name="leading" /></div>',
})

function mountPen(configuration = false, catalogSide?: 'street' | 'yard') {
  return mount(Pen, {
    props: { configuration, catalogSide },
    global: {
      stubs: { B24Button: defineComponent({ props: ['label'], template: '<button>{{ label }}</button>' }), B24SelectMenu: SelectStub, SelectMenu: SelectStub, ImageViewer: true },
    },
  })
}

async function validateBeforeLeave(wrapper: VueWrapper): Promise<boolean> {
  return await (wrapper.vm as unknown as {
    validateBeforeLeave: () => boolean | Promise<boolean>
  }).validateBeforeLeave()
}

function getNextButton(wrapper: VueWrapper) {
  const button = wrapper.findAll('button').find(candidate => candidate.text() === 'Далее')
  if (!button) throw new Error('Кнопка «Далее» не найдена')
  return button
}

describe('independent additional pens', () => {
  beforeEach(() => {
    sessionStorage.clear()
    setActivePinia(createPinia())
    vi.clearAllMocks()
    vi.mocked(saveWicketData).mockResolvedValue(undefined as never)
    const calc = useCalculation()
    calc.reset()
    calc.modelId.value = '1'
    calc.orderId.value = 42
    calc.productRowId.value = 7
    calc.penProvided.value = 'manufacturer'
    calc.penInstalled.value = 'manufacturer'
    vi.mocked(getAdditionalPens).mockResolvedValue({ items: [
      { materialItemId: 7, marking: 'Renamed', canUseFrameColor: true, colors: [{ id: 3, name: 'Any caption' }] },
      { materialItemId: 8, marking: 'Other', canUseFrameColor: false, colors: [{ id: 4, name: 'Цвет каркаса' }] },
    ] })
  })
  it('saves side modes and notes before loading a catalog for only the standard side', async () => {
    const configuration = mountPen(true)
    await flushPromises()
    expect(getAdditionalPens).not.toHaveBeenCalled()
    expect(configuration.find('table').exists()).toBe(false)
    expect(configuration.get('[data-testid="pen-mode-street-standard"]').classes()).toContain('wicket-option-button')
    await configuration.get('[data-testid="pen-mode-street-standard"]').trigger('click')
    await configuration.get('[data-testid="pen-mode-yard-customer"]').trigger('click')
    expect(configuration.find('textarea[name="street-pen-note"]').exists()).toBe(false)
    await configuration.get('textarea[name="yard-pen-note"]').setValue('Ручку привезёт заказчик')
    await getNextButton(configuration).trigger('click')
    await flushPromises()
    expect(configuration.emitted('next')).toHaveLength(1)
    expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({
      additionalPenStreetMode: 'standard', additionalPenStreetMaterialItemId: null,
      additionalPenYardMode: 'customer', additionalPenYardNote: 'Ручку привезёт заказчик',
      additionalPenYardMaterialItemId: null, isTherePen: 1,
    }))
    configuration.unmount()

    const catalog = mountPen()
    await flushPromises()
    expect(catalog.findAll('table')).toHaveLength(1)
    expect(catalog.find('input[name="yard-pen"]').exists()).toBe(false)
    expect(await validateBeforeLeave(catalog)).toBe(false)
    await catalog.get('input[name="street-pen"][value="7"]').setValue(true)
    await flushPromises()
    expect(await validateBeforeLeave(catalog)).toBe(true)
    expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({
      additionalPenStreetMode: 'standard', additionalPenStreetMaterialItemId: 7,
      additionalPenYardMode: 'customer', additionalPenYardNote: 'Ручку привезёт заказчик',
    }))
  })

  it('saves each standard handle on its own catalog step', async () => {
    useCalculation().loadFromApi({
      additionalPenSidesConfigured: 1,
      additionalPenStreetMode: 'standard',
      additionalPenYardMode: 'standard',
    })
    for (const [side, id] of [['street', 7], ['yard', 8]] as const) {
      const catalog = mountPen(false, side)
      await flushPromises()
      expect(catalog.findAll('table')).toHaveLength(1)
      const checkbox = catalog.get(`input[name="${side}-pen"][value="${id}"]`)
      expect(await validateBeforeLeave(catalog)).toBe(false)
      const saves = vi.mocked(saveWicketData).mock.calls.length
      await checkbox.setValue(true)
      expect(saveWicketData).toHaveBeenCalledTimes(saves)
      await getNextButton(catalog).trigger('click')
      await flushPromises()
      expect(catalog.emitted('next')).toHaveLength(1)
      expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({
        additionalPenStreetMaterialItemId: 7,
        additionalPenYardMaterialItemId: side === 'street' ? null : 8,
      }))
      catalog.unmount()
    }
    const street = mountPen(false, 'street')
    await flushPromises()
    expect(street.get<HTMLInputElement>('input[name="street-pen"][value="7"]').element.checked).toBe(true)
    street.unmount()
  })

  it.each([
    ['street', 'custom', 'с улицы'],
    ['street', 'customer', 'с улицы'],
    ['yard', 'custom', 'со двора'],
    ['yard', 'customer', 'со двора'],
  ])('requires a note for the %s %s handle', async (side, mode, label) => {
    const wrapper = mountPen(true)
    await wrapper.get(`[data-testid="pen-mode-${side}-${mode}"]`).trigger('click')
    const note = wrapper.get(`textarea[name="${side}-pen-note"]`)
    await note.setValue('  \n  ')
    await getNextButton(wrapper).trigger('click')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain(label)
    expect(wrapper.emitted('next')).toBeUndefined()
    expect(saveWicketData).not.toHaveBeenCalled()
    await note.setValue('По эскизу')
    expect(await validateBeforeLeave(wrapper)).toBe(true)
    wrapper.unmount()
  })

  it.each(['street', 'yard'])('clears only the %s note when switching handle type', async (side) => {
    const otherSide = side === 'street' ? 'yard' : 'street'
    const wrapper = mountPen(true)
    const selectMode = (target: string, mode: string) =>
      wrapper.get(`[data-testid="pen-mode-${target}-${mode}"]`).trigger('click')
    const note = (target: string) => wrapper.get<HTMLTextAreaElement>(`textarea[name="${target}-pen-note"]`)

    await selectMode(side, 'custom')
    await selectMode(otherSide, 'customer')
    await note(side).setValue('По эскизу')
    await note(otherSide).setValue('Модель заказчика')
    await selectMode(side, 'custom')
    expect(note(side).element.value).toBe('По эскизу')

    await selectMode(side, 'customer')
    expect(note(side).element.value).toBe('')
    expect(note(otherSide).element.value).toBe('Модель заказчика')
    await note(side).setValue('Другая модель')
    await selectMode(side, 'none')
    await selectMode(side, 'customer')
    expect(note(side).element.value).toBe('')
    wrapper.unmount()
  })

  it('restores a custom note and clears former catalog selection when the side changes mode', async () => {
    const calc = useCalculation()
    calc.loadFromApi({
      additionalPenSidesConfigured: 1,
      additionalPenStreetMode: 'standard', additionalPenStreetMaterialItemId: 7,
      additionalPenYardMode: 'custom', additionalPenYardNote: 'По эскизу',
    })
    const wrapper = mountPen(true)
    expect(wrapper.get('textarea[name="yard-pen-note"]').element).toHaveProperty('value', 'По эскизу')
    await wrapper.get('[data-testid="pen-mode-street-none"]').trigger('click')
    expect(await validateBeforeLeave(wrapper)).toBe(true)
    expect(getAdditionalPens).not.toHaveBeenCalled()
    expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({
      additionalPenStreetMode: 'none', additionalPenStreetMaterialItemId: null,
      additionalPenYardMode: 'custom', additionalPenYardNote: 'По эскизу', isTherePen: 1,
    }))
  })

  it('shows the item price on both sides, including an explicit zero price', async () => {
    vi.mocked(getAdditionalPens).mockResolvedValueOnce({ items: [
      { materialItemId: 7, marking: 'Ручка', price: 1250.5, canUseFrameColor: true, colors: [] },
      { materialItemId: 8, marking: 'Другая', price: 0, canUseFrameColor: true, colors: [] },
    ] })
    const wrapper = mountPen()
    await flushPromises()
    for (const side of ['street', 'yard']) {
      expect(wrapper.get(`[data-pen-price="${side}-7"]`).text().replace(/\s/g, ' ')).toBe('1 250,50 ₽')
      expect(wrapper.get(`[data-pen-price="${side}-8"]`).text().replace(/\s/g, ' ')).toBe('0,00 ₽')
    }
    expect(saveWicketData).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('filters handle names independently through the dropdown without changing the selected handle', async () => {
    const wrapper = mountPen()
    await flushPromises()
    const street = wrapper.get('section:has(input[name="street-pen"])')
    const yard = wrapper.get('section:has(input[name="yard-pen"])')
    expect(street.get('h2').classes()).toContain('text-center')
    expect(yard.get('h2').classes()).toContain('text-center')
    await street.get('input[value="7"]').setValue(true)
    const filter = street.getComponent(MaterialFilterMenu)
    expect(filter.props('searchPlaceholder')).toBe('Поиск по наименованию')
    expect(filter.props('options')).toEqual([{ id: '7', name: 'Renamed' }, { id: '8', name: 'Other' }])
    filter.vm.$emit('update:modelValue', ['8'])
    await flushPromises()
    expect(street.find('input[value="7"]').exists()).toBe(false)
    expect(street.find('input[value="8"]').exists()).toBe(true)
    expect(yard.find('input[value="7"]').exists()).toBe(true)
    filter.vm.$emit('update:modelValue', [])
    await flushPromises()
    expect(street.get('input[value="7"]').element).toHaveProperty('checked', true)
  })

  it('sorts each catalog independently and keeps the selected handle color below its row', async () => {
    vi.mocked(getAdditionalPens).mockResolvedValueOnce({ items: [
      { materialItemId: 7, marking: 'Бета', price: 2500, mountingType: 'threaded', canUseFrameColor: false, colors: [{ id: 4, name: 'Чёрный' }] },
      { materialItemId: 8, marking: 'Альфа', price: 650, canUseFrameColor: true, colors: [] },
      { materialItemId: 9, marking: 'Гамма', price: 1800, canUseFrameColor: true, colors: [] },
    ] })
    const calc = useCalculation()
    calc.additionalPenStreetMode.value = 'standard'
    calc.additionalPenYardMode.value = 'standard'
    const wrapper = mountPen()
    await flushPromises()
    const street = wrapper.get('section:has(input[name="street-pen"])')
    const yard = wrapper.get('section:has(input[name="yard-pen"])')
    const order = (side: typeof street) => side.findAll('input[type="checkbox"]').map(input => input.attributes('value'))
    await street.get('input[value="7"]').setValue(true)
    expect(order(street)).toEqual(['7', '9', '8'])

    await street.get('[data-material-sort="price"]').trigger('click')
    expect(order(street)).toEqual(['8', '9', '7'])
    expect(order(yard)).toEqual(['7', '9', '8'])
    expect(street.get('input[value="7"]').element.closest('tr')?.nextElementSibling?.textContent).toContain('Чёрный')

    const name = street.get('[data-material-sort="marking"]')
    await name.trigger('click')
    expect(order(street)).toEqual(['8', '7', '9'])
    await name.trigger('click')
    expect(order(street)).toEqual(['9', '7', '8'])
    expect(name.element.closest('th')?.getAttribute('aria-sort')).toBe('descending')
  })

  it('shows compact photo tables and places the color control immediately below the selected handle', async () => {
    vi.mocked(getAdditionalPens).mockResolvedValueOnce({ items: [
      { materialItemId: 7, marking: 'Ручка', mountingType: 'threaded', canUseFrameColor: true, colors: [{ id: 4, name: 'Белый', hex: '#F4F4F4' }], imageUrls: ['/pen.jpg'] },
    ] })
    useCalculation().colorShieldHex.value = '#315c2b'
    const wrapper = mountPen()
    await flushPromises()
    expect(wrapper.findAll('.catalog-table-container table')).toHaveLength(2)
    expect(wrapper.findAll('image-viewer-stub[compact="true"]')).toHaveLength(2)
    expect(wrapper.findAll('input[type="checkbox"]')).toHaveLength(4)
    for (const side of ['street', 'yard']) {
      const handle = wrapper.get(`input[name="${side}-pen"][value="7"]`)
      expect(wrapper.find(`[data-testid="${side}-pen-color"]`).exists()).toBe(false)
      await handle.setValue(true)
      const color = wrapper.get(`[data-testid="${side}-pen-color"]`)
      expect(color.element.closest('tr')).toBe(handle.element.closest('tr')?.nextElementSibling)
      expect(color.element.closest('td')?.colSpan).toBe(3)
    }
    const [streetColor] = wrapper.findAllComponents(ColorSelectMenu)
    expect(streetColor!.props('items')).toEqual([{ id: 'frame', label: 'Цвет каркаса', hex: '#315c2b' }, { id: 4, label: 'Белый', hex: '#F4F4F4' }])
    streetColor!.vm.$emit('update:modelValue', 4)
    await flushPromises()
    expect(wrapper.get('[data-testid="street-pen-color"] [data-color-swatch]').attributes('style')).toContain('background-color: #F4F4F4')
    expect(await validateBeforeLeave(wrapper)).toBe(true)
    expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ additionalPenStreetColorId: 4 }))
    streetColor!.vm.$emit('update:modelValue', 'frame')
    expect(await validateBeforeLeave(wrapper)).toBe(true)
    expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ additionalPenStreetColorId: null }))
  })

  it('does not select a first model or save on mount', async () => {
    const wrapper = mountPen()
    await flushPromises()
    expect(wrapper.text()).toContain('Ручка с улицы')
    expect(wrapper.text()).toContain('Ручка со двора')
    expect(wrapper.findAll('input[value="7"]:checked')).toHaveLength(0)
    expect(saveWicketData).not.toHaveBeenCalled()
  })
  it('saves two independent welded models with fixed manufacturer roles', async () => {
    const wrapper = mountPen()
    await flushPromises()
    await wrapper.get('input[name="street-pen"][value="7"]').setValue(true)
    await wrapper.get('input[name="yard-pen"][value="8"]').setValue(true)
    await flushPromises()
    expect(wrapper.findAllComponents(ColorSelectMenu)).toHaveLength(0)
    expect(await validateBeforeLeave(wrapper)).toBe(true)
    expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({
      additionalPenSidesConfigured: 1, additionalPenStreetMaterialItemId: 7, additionalPenStreetColorId: null,
      additionalPenYardMaterialItemId: 8, additionalPenYardColorId: null, additionalPenMaterialItemId: null, penColorId: null,
      isTherePen: 1, penProvided: 'manufacturer', penInstalled: 'manufacturer',
    }))
  })
  it('saves universal references in explicit material item fields', async () => {
    const wrapper = mountPen()
    await flushPromises()
    await wrapper.get('input[name="street-pen"][value="7"]').setValue(true)
    await flushPromises()
    expect(await validateBeforeLeave(wrapper)).toBe(true)
    expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ additionalPenStreetMaterialItemId: 7 }))
    expect(saveWicketData).toHaveBeenLastCalledWith(expect.not.objectContaining({ additionalPenStreetId: 7 }))
  })
  it('keeps distinct legacy and universal ID namespaces when restoring and saving', async () => {
    const calc = useCalculation()
    calc.loadFromApi({ additionalPenSidesConfigured: 1, additionalPenStreetId: 7, additionalPenStreetMaterialItemId: 107 })
    vi.mocked(getAdditionalPens).mockResolvedValue({ items: [{ materialItemId: 107, marking: 'Universal', canUseFrameColor: true, colors: [] }] })
    const wrapper = mountPen()
    await flushPromises()
    expect(wrapper.get('input[name="street-pen"][value="107"]').element).toHaveProperty('checked', true)
    expect(saveWicketData).not.toHaveBeenCalled()
    expect(await validateBeforeLeave(wrapper)).toBe(true)
    expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ additionalPenStreetMaterialItemId: 107 }))
    expect(saveWicketData).toHaveBeenLastCalledWith(expect.not.objectContaining({ additionalPenStreetId: 107 }))
    expect(calc.additionalPenStreetId.value).toBeNull()
  })
  it('does not guess a matching numeric material ID when legacy mapping is missing', async () => {
    const calc = useCalculation()
    calc.loadFromApi({ additionalPenSidesConfigured: 1, additionalPenStreetId: 7 })
    const wrapper = mountPen()
    await flushPromises()
    expect(wrapper.findAll('input[name="street-pen"]:checked')).toHaveLength(0)
    expect(await validateBeforeLeave(wrapper)).toBe(false)
    expect(saveWicketData).not.toHaveBeenCalled()
    expect(calc.additionalPenStreetId.value).toBe(7)
    await wrapper.get('input[name="street-pen"][value="none"]').setValue(true)
    await flushPromises()
    expect(await validateBeforeLeave(wrapper)).toBe(true)
    expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ additionalPenStreetMaterialItemId: null, isTherePen: 0 }))
  })
  it('preserves legacy choice without assigning a side and requires explicit resolution', async () => {
    const calc = useCalculation()
    calc.additionalPenId.value = 7
    calc.additionalPenMaterialItemId.value = 7
    calc.penColorId.value = 3
    const wrapper = mountPen()
    await flushPromises()
    expect(wrapper.text()).toContain('Renamed')
    expect(wrapper.text()).toContain('Any caption')
    expect(saveWicketData).not.toHaveBeenCalled()
    expect(await validateBeforeLeave(wrapper)).toBe(false)
    expect(calc.additionalPenId.value).toBe(7)
    await wrapper.get('input[name="street-pen"][value="none"]').setValue(true)
    await wrapper.get('input[name="yard-pen"][value="none"]').setValue(true)
    await flushPromises()
    expect(await validateBeforeLeave(wrapper)).toBe(true)
    expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ isTherePen: 0, additionalPenMaterialItemId: null }))
  })
  it('blocks unknown IDs and accepts welded handles without separate colours', async () => {
    const calc = useCalculation()
    calc.loadFromApi({ additionalPenSidesConfigured: 1, additionalPenStreetMaterialItemId: 999, additionalPenYardMaterialItemId: null })
    const wrapper = mountPen()
    await flushPromises()
    expect(await validateBeforeLeave(wrapper)).toBe(false)
    await wrapper.get('input[name="street-pen"][value="8"]').setValue(true)
    expect(await validateBeforeLeave(wrapper)).toBe(true)
  })
  it('blocks Next on save failure and retries without losing either side', async () => {
    const wrapper = mountPen()
    await flushPromises()
    await wrapper.get('input[name="street-pen"][value="7"]').setValue(true)
    await flushPromises()
    vi.mocked(saveWicketData).mockRejectedValue(new Error('offline'))
    expect(await validateBeforeLeave(wrapper)).toBe(false)
    expect(wrapper.text()).toContain('Не удалось сохранить')
    vi.mocked(saveWicketData).mockResolvedValue(undefined as never)
    expect(await validateBeforeLeave(wrapper)).toBe(true)
    expect(useCalculation().additionalPenStreetMaterialItemId.value).toBe(7)
  })
  it('restores both numeric FK selections and captions without saving', async () => {
    const calc = useCalculation()
    calc.loadFromApi({ additionalPenSidesConfigured: 1, additionalPenStreetMaterialItemId: 7, additionalPenStreetColorId: null, additionalPenYardMaterialItemId: 8, additionalPenYardColorId: 4, penProvidedCode: 'manufacturer', penInstalledCode: 'customer' })
    const wrapper = mountPen()
    await flushPromises()
    expect(wrapper.get('input[name="street-pen"][value="7"]').element).toHaveProperty('checked', true)
    expect(wrapper.get('input[name="yard-pen"][value="8"]').element).toHaveProperty('checked', true)
    expect(wrapper.findAllComponents(ColorSelectMenu)).toHaveLength(0)
    expect(wrapper.text()).toContain('Окрашивается в цвет каркаса')
    expect(saveWicketData).not.toHaveBeenCalled()
    expect(await validateBeforeLeave(wrapper)).toBe(true)
  })
  it('automatically saves the only available handle color and hides the selector', async () => {
    const threaded = {
      materialItemId: 9, marking: 'Разъёмная', mountingType: 'threaded' as const, price: 650,
      canUseFrameColor: false, colors: [{ id: 4, name: 'Чёрный' }],
    }
    vi.mocked(getAdditionalPens).mockResolvedValueOnce({ items: [threaded] })
    const wrapper = mountPen()
    await flushPromises()
    expect(getAdditionalPens).toHaveBeenCalledWith('1')
    await wrapper.get('input[name="street-pen"][value="9"]').setValue(true)
    await flushPromises()
    expect(wrapper.find('[data-testid="street-pen-color"]').exists()).toBe(false)
    const selected = wrapper.get('input[name="street-pen"][value="9"]').element.closest('tr')
    expect(selected?.nextElementSibling?.textContent).toContain('Чёрный')
    expect(selected?.nextElementSibling?.querySelector('td')?.colSpan).toBe(4)
    expect(await validateBeforeLeave(wrapper)).toBe(true)
    expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({
      additionalPenStreetMaterialItemId: 9, additionalPenStreetColorId: 4,
    }))
    wrapper.unmount()
  })

  it('requests handles for the current model and fixes roles without exposing participant controls', async () => {
    const calc = useCalculation()
    calc.loadFromApi({ additionalPenSidesConfigured: 1, additionalPenStreetMaterialItemId: 7, penProvidedCode: 'customer', penInstalledCode: 'unknown' })
    const wrapper = mountPen()
    await flushPromises()
    expect(getAdditionalPens).toHaveBeenCalledWith('1')
    expect(wrapper.find('input[name="penProvided"]').exists()).toBe(false)
    expect(wrapper.find('input[name="penInstalled"]').exists()).toBe(false)
    expect(saveWicketData).not.toHaveBeenCalled()
    expect(await validateBeforeLeave(wrapper)).toBe(true)
    expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ penProvided: 'manufacturer', penInstalled: 'manufacturer' }))
  })
  it('waits for the latest edit before emitting Next', async () => {
    const wrapper = mountPen()
    await flushPromises()
    let finish!: (value: never) => void
    vi.mocked(saveWicketData).mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    let finishLatest!: (value: never) => void
    vi.mocked(saveWicketData).mockImplementationOnce(() => new Promise(resolve => { finishLatest = resolve }))
    await getNextButton(wrapper).trigger('click')
    await flushPromises()
    await wrapper.get('input[name="street-pen"][value="7"]').setValue(true)
    finish(undefined as never)
    await flushPromises()
    expect(wrapper.emitted('next')).toBeUndefined()
    finishLatest(undefined as never)
    await flushPromises()
    expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ additionalPenStreetMaterialItemId: 7 }))
    expect(wrapper.emitted('next')).toHaveLength(1)
  })
  it('restores legacy store and summary on rejection while keeping the UI ready to retry', async () => {
    const calc = useCalculation()
    calc.additionalPenId.value = 7
    calc.additionalPenMaterialItemId.value = 7
    calc.penColorId.value = 3
    calc.additionalPenMarking.value = 'Previous'
    calc.updateOrCreateBlock('additionalPen', [{ paramCode: 'penModel', name: 'Модель', value: 'Previous' }], 'Дополнительная ручка')
    const previous = JSON.parse(JSON.stringify(calc.data.value.find(block => block.blockCode === 'additionalPen')))
    vi.mocked(saveWicketData).mockRejectedValue(new Error('offline'))
    const wrapper = mountPen()
    await flushPromises()
    await wrapper.get('input[name="street-pen"][value="7"]').setValue(true)
    await flushPromises()
    expect(await validateBeforeLeave(wrapper)).toBe(false)
    expect(calc.additionalPenId.value).toBe(7)
    expect(calc.penColorId.value).toBe(3)
    expect(calc.additionalPenSidesConfigured.value).toBe(0)
    expect(calc.additionalPenStreetMaterialItemId.value).toBe(null)
    expect(calc.data.value.find(block => block.blockCode === 'additionalPen')).toEqual(previous)
    expect(wrapper.get('input[name="street-pen"][value="7"]').element).toHaveProperty('checked', true)
    vi.mocked(saveWicketData).mockResolvedValue(undefined as never)
    expect(await validateBeforeLeave(wrapper)).toBe(true)
    expect(calc.additionalPenId.value).toBe(null)
    expect(calc.additionalPenStreetMaterialItemId.value).toBe(7)
  })
  it('keeps successfully persisted fields when recalculation fails', async () => {
    const calc = useCalculation()
    calc.additionalPenId.value = 7
    calc.additionalPenMaterialItemId.value = 7
    calc.priceRetail.value = 1000
    vi.mocked(recalculate).mockRejectedValue(new Error('recalculation failed'))
    const wrapper = mountPen()
    await flushPromises()
    await wrapper.get('input[name="street-pen"][value="7"]').setValue(true)
    expect(await validateBeforeLeave(wrapper)).toBe(false)
    expect(calc.additionalPenSidesConfigured.value).toBe(1)
    expect(calc.additionalPenId.value).toBe(null)
    expect(calc.additionalPenStreetMaterialItemId.value).toBe(7)
    expect(await validateBeforeLeave(wrapper)).toBe(false)
    expect(calc.additionalPenStreetMaterialItemId.value).toBe(7)
  })
  it('queues changes while saving and sends the latest complete selection', async () => {
    const wrapper = mountPen()
    await flushPromises()
    let resolve!: (value: never) => void
    vi.mocked(saveWicketData).mockImplementationOnce(() => new Promise(done => { resolve = done }))
    await wrapper.get('input[name="street-pen"][value="7"]').setValue(true)
    await getNextButton(wrapper).trigger('click')
    await flushPromises()
    await wrapper.get('input[name="yard-pen"][value="7"]').setValue(true)
    resolve(undefined as never)
    await flushPromises()
    expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ additionalPenStreetMaterialItemId: 7, additionalPenYardMaterialItemId: 7 }))
  })
})
