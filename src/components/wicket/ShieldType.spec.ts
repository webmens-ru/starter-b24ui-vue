import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { useCalculation } from '../../composables/useCalculation'
import ShieldType from './ShieldType.vue'

vi.mock('../../app/api/wicket', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../app/api/wicket')>()),
  getColorShield: vi.fn().mockResolvedValue({ colorShield: [] }),
  getNetWidths: vi.fn().mockResolvedValue({ netWidths: [{ id: '150', name: '150' }] }),
  getNets: vi.fn().mockResolvedValue({
    items: [
      { id: 31, model: 'Сетка 150', imageUrl: '/net.png', sizeA: 150, sizeB: 150, thickness: 1, price: 100 },
      { id: 45, model: 'Произвольная подпись 999', imageUrl: '/other.png', sizeA: 300, sizeB: 150, thickness: 1, price: 200 },
    ],
  }),
  getNetsByWidth: vi.fn().mockResolvedValue({
    items: [{ id: 31, model: 'Сетка 150', imageUrl: '/net.png', sizeA: 150, sizeB: 150, thickness: 1, price: 100 }],
  }),
  saveWicketData: vi.fn().mockResolvedValue(undefined),
  recalculate: vi.fn().mockResolvedValue({ priceDealer: 0, priceRetail: 0 }),
}))

const { saveWicketData, recalculate, getNets } = await import('../../app/api/wicket')

const router = createRouter({
  history: createMemoryHistory(),
  routes: [{ path: '/', component: { template: '<div />' } }],
})

function mountShieldType() {
  return mount(ShieldType, {
    global: {
      plugins: [router],
      stubs: {
        B24Button: true,
        B24Modal: true,
        B24SelectMenu: true,
      },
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

describe('ShieldType top-only subtype', () => {
  beforeEach(() => {
    sessionStorage.clear()
    setActivePinia(createPinia())
    const calc = useCalculation()
    calc.reset()
    calc.number.value = 42
    calc.productRowId.value = 7
    calc.modelId.value = '1'
    calc.openingOrientation.value = { opensOutward: true, hingeSide: 'left' }
    vi.mocked(saveWicketData).mockClear()
    vi.mocked(recalculate).mockClear()
  })

  it('keeps an existing fractional size but rejects a new fractional edit', async () => {
    const calc = useCalculation()
    calc.shieldType.value = 'lowerNet'
    calc.heightLowerPart.value = '275.6'
    calc.netWidthProviderLower.value = 'customer'
    calc.customerNetNote.value = 'Сетка заказчика'
    const wrapper = mountShieldType()
    await flushPromises()
    const field = wrapper.get<HTMLInputElement>('#heightLowerPartCustom')
    expect(field.element.value).toBe('276')
    expect(await validateBeforeLeave(wrapper)).toBe(true)
    expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ heightLowerPart: '275.6' }))
    vi.mocked(saveWicketData).mockClear()
    await field.setValue('277.3')
    expect(await validateBeforeLeave(wrapper)).toBe(false)
    expect(saveWicketData).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('shows and saves a multiline note only for customer mesh', async () => {
    const calc = useCalculation()
    calc.shieldType.value = 'lowerNet'
    const wrapper = mountShieldType()
    await flushPromises()
    expect(wrapper.find('#customerNetNote').exists()).toBe(false)

    await wrapper.get('input[name="provider-lower"][value="customer"]').setValue(true)
    await flushPromises()
    await wrapper.get('#heightLowerPartCustom').setValue('275')
    const note = wrapper.get('textarea#customerNetNote')
    expect(await validateBeforeLeave(wrapper)).toBe(false)
    await note.setValue('   ')
    expect(await validateBeforeLeave(wrapper)).toBe(false)
    expect(note.attributes('required')).toBeDefined()
    expect(note.attributes('aria-invalid')).toBe('true')
    expect(wrapper.get('#customer-net-note-error').text()).toBe('Заполните примечание к сетке')
    await wrapper.get('textarea#customerNetNote').setValue('Сетка заказчика\nПередать в цех')
    expect(await validateBeforeLeave(wrapper)).toBe(true)
    expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({
      netWidthProviderLower: 'customer',
      customerNetNote: 'Сетка заказчика\nПередать в цех',
    }))
    await wrapper.get('input[name="provider-lower"][value="executor"]').setValue(true)
    await flushPromises()
    expect(wrapper.find('#customerNetNote').exists()).toBe(false)
    await wrapper.findAll('.grille-net-card')[0]!.trigger('click')
    expect(await validateBeforeLeave(wrapper)).toBe(true)
    expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ customerNetNote: null }))
    wrapper.unmount()
  })

  it.each([
    ['upperNet', 'top'],
    ['lowerNet', 'lower'],
    ['sideNet', 'side'],
  ] as const)('clears the note when switching the mesh option on %s', async (subtype, section) => {
    useCalculation().shieldType.value = subtype
    const wrapper = mountShieldType()
    await flushPromises()
    const select = (value: string) => wrapper.get(`input[name="provider-${section}"][value="${value}"]`).setValue(true)

    await select('customer')
    await wrapper.get('#customerNetNote').setValue('Примечание заказчика')
    await select('customExecutor')
    expect(wrapper.get<HTMLTextAreaElement>('#customerNetNote').element.value).toBe('')
    await wrapper.get('#customerNetNote').setValue('Изготовить по образцу')
    await select('executor')
    await select('customExecutor')
    expect(wrapper.get<HTMLTextAreaElement>('#customerNetNote').element.value).toBe('')
    expect(saveWicketData).not.toHaveBeenCalled()
  })

  it('requires a size and note for a nonstandard manufacturer mesh and restores its mode', async () => {
    const calc = useCalculation()
    calc.shieldType.value = 'lowerNet'
    const wrapper = mountShieldType()
    await flushPromises()
    const option = 'input[name="provider-lower"][value="customExecutor"]'
    await wrapper.get(option).setValue(true)
    expect(wrapper.find('.grille-net-card').exists()).toBe(false)
    expect(await validateBeforeLeave(wrapper)).toBe(false)
    expect(wrapper.get('#heightLowerPartCustom-error').text()).toBe('Введите целое число от 50 до 500 мм')
    await wrapper.get('#heightLowerPartCustom').setValue('275')
    expect(await validateBeforeLeave(wrapper)).toBe(false)
    await wrapper.get('#customerNetNote').setValue('Изготовить по образцу')
    expect(await validateBeforeLeave(wrapper)).toBe(true)
    expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({
      netWidthProviderLower: 'customExecutor',
      heightLowerPart: 275,
      assortmentHeightLowerNetId: null,
      customerNetNote: 'Изготовить по образцу',
    }))
    wrapper.unmount()

    const reopened = mountShieldType()
    await flushPromises()
    expect(reopened.get<HTMLInputElement>(option).element.checked).toBe(true)
    expect(reopened.get<HTMLTextAreaElement>('#customerNetNote').element.value).toBe('Изготовить по образцу')
    reopened.unmount()
  })

  it.each([
    ['upperNet', ['top']],
    ['lowerNet', ['lower']],
    ['upperAndLowerNet', ['top', 'lower']],
    ['sideNet', ['side']],
  ] as const)('selects the manufacturer by default when switching from no mesh to %s', async (subtype, sections) => {
    const calc = useCalculation()
    calc.shieldType.value = 'noNet'
    calc.netWidthProviderTop.value = ''
    calc.netWidthProviderLower.value = ''
    calc.netWidthProviderSide.value = ''
    const wrapper = mountShieldType()
    await flushPromises()
    await wrapper.get(`input[value="${subtype}"]`).setValue(true)
    for (const section of sections) {
      const option = wrapper.get<HTMLInputElement>(`input[name="provider-${section}"][value="executor"]`)
      expect(option.element.checked).toBe(true)
      expect(option.element.closest('label')?.textContent).toContain('Сетка исполнителя стандартная')
    }
    wrapper.unmount()
  })

  it.each([
    ['upperNet', 'heightTopPart', 'assortmentHeightUpperNetId'],
    ['lowerNet', 'heightLowerPart', 'assortmentHeightLowerNetId'],
    ['sideNet', 'widthSidePart', 'assortmentSideGrilleNetId'],
  ] as const)('selects any available mesh for %s and derives size from data', async (subtype, sizeField, idField) => {
    const calc = useCalculation()
    calc.shieldType.value = subtype
    const wrapper = mountShieldType()
    await flushPromises()
    expect(wrapper.findAll('.grille-net-card')).toHaveLength(2)
    expect(getNextButton(wrapper).attributes('disabled')).toBeDefined()
    expect(wrapper.find('.ring-red-500').exists()).toBe(true)
    expect(wrapper.text()).toContain('Ширина 150 мм')
    expect(wrapper.text()).toContain('Ширина 300 мм')
    expect(wrapper.find('b24-select-menu-stub').exists()).toBe(false)
    await wrapper.findAll('.grille-net-card')[1]!.trigger('click')
    await flushPromises()
    expect(getNextButton(wrapper).attributes('disabled')).toBeUndefined()
    expect(wrapper.find('.ring-red-500').exists()).toBe(false)
    expect(await validateBeforeLeave(wrapper)).toBe(true)
    expect(calc[sizeField].value).toBe('300')
    expect(calc[idField].value).toBe(45)
    expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ [sizeField]: '300', [idField]: 45 }))
    wrapper.unmount()
  })

  it.each([
    ['upperNet', 'top', 'heightTopPart', 'netWidthProviderTop'],
    ['lowerNet', 'lower', 'heightLowerPart', 'netWidthProviderLower'],
    ['sideNet', 'side', 'widthSidePart', 'netWidthProviderSide'],
  ] as const)('requires a fresh size when switching %s between customer and executor', async (subtype, section, sizeField, providerField) => {
    const calc = useCalculation()
    calc.shieldType.value = subtype
    calc.grilleLocation.value = 'lock'
    calc[providerField].value = 'customer'
    calc[sizeField].value = '275'
    const wrapper = mountShieldType()
    await flushPromises()
    expect(calc[sizeField].value).toBe('275')

    await wrapper.get(`input[name="provider-${section}"][value="executor"]`).setValue(true)
    expect(calc[sizeField].value).toBe('275')
    expect(wrapper.find('.grille-net-card.card-selected').exists()).toBe(false)
    expect(await validateBeforeLeave(wrapper)).toBe(false)
    expect(saveWicketData).not.toHaveBeenCalled()

    await wrapper.findAll('.grille-net-card')[1]!.trigger('click')
    expect(await validateBeforeLeave(wrapper)).toBe(true)
    expect(calc[sizeField].value).toBe('300')

    await wrapper.get(`input[name="provider-${section}"][value="customer"]`).setValue(true)
    const manualSize = wrapper.get<HTMLInputElement>(`#${sizeField}Custom`)
    expect(manualSize.element.value).toBe('')
    expect(calc[sizeField].value).toBe('300')
    expect(await validateBeforeLeave(wrapper)).toBe(false)
    await wrapper.get('#customerNetNote').setValue('Сетка заказчика')
    if (section !== 'side') {
      expect(manualSize.attributes('min')).toBe('50')
      expect(manualSize.attributes('max')).toBe('500')
      for (const height of ['49', '501', '100.5']) {
        await manualSize.setValue(height)
        expect(getNextButton(wrapper).attributes('disabled')).toBeDefined()
        expect(await validateBeforeLeave(wrapper)).toBe(false)
      }
      for (const height of ['50', '500']) {
        await manualSize.setValue(height)
        expect(getNextButton(wrapper).attributes('disabled')).toBeUndefined()
      }
    }
    await manualSize.setValue('245')
    expect(await validateBeforeLeave(wrapper)).toBe(true)
    expect(Number(calc[sizeField].value)).toBe(245)
    wrapper.unmount()
  })

  it.each([
    ['upperNet', 'top', 'heightTopPart'],
    ['lowerNet', 'lower', 'heightLowerPart'],
  ] as const)('limits catalog and empty-section heights for %s to 50–500 mm', async (subtype, section, field) => {
    const calc = useCalculation()
    calc.shieldType.value = subtype
    vi.mocked(getNets).mockResolvedValueOnce({
      items: [49, 50, 500, 501].map(sizeA => ({
        id: sizeA, model: `Сетка ${sizeA}`, imageUrl: '/net.png', sizeA, sizeB: 150, thickness: 1, price: 100,
      })),
    })
    const wrapper = mountShieldType()
    await flushPromises()
    expect(wrapper.findAll('.grille-net-card img').map(card => card.attributes('alt'))).toEqual(['Сетка 50', 'Сетка 500'])
    await wrapper.get('img[alt="Сетка 500"]').trigger('click')
    expect(await validateBeforeLeave(wrapper)).toBe(true)
    await wrapper.get(`input[name="provider-${section}"][value=""]`).setValue(true)
    const input = wrapper.get(`#${field}Custom`)
    await input.setValue('501')
    expect(getNextButton(wrapper).attributes('disabled')).toBeDefined()
    await input.setValue('50')
    expect(getNextButton(wrapper).attributes('disabled')).toBeUndefined()
    wrapper.unmount()
  })

  it('limits catalog and entered side grille widths to 500 mm', async () => {
    const calc = useCalculation()
    calc.shieldType.value = 'sideNet'
    calc.grilleLocation.value = 'lock'
    vi.mocked(getNets).mockResolvedValueOnce({
      items: [500, 501].map(sizeA => ({
        id: sizeA, model: `Сетка ${sizeA}`, imageUrl: '/net.png', sizeA, sizeB: 150, thickness: 1, price: 100,
      })),
    })
    const wrapper = mountShieldType()
    await flushPromises()
    expect(wrapper.findAll('.grille-net-card img').map(card => card.attributes('alt'))).toEqual(['Сетка 500'])
    await wrapper.get('input[name="provider-side"][value=""]').setValue(true)
    const input = wrapper.get('#widthSidePartCustom')
    expect(input.attributes('max')).toBe('500')
    await input.setValue('501')
    expect(getNextButton(wrapper).attributes('disabled')).toBeDefined()
    await input.setValue('500')
    expect(getNextButton(wrapper).attributes('disabled')).toBeUndefined()
    wrapper.unmount()
  })

  it('keeps catalog available after switching provider and frame subtype', async () => {
    const calc = useCalculation()
    calc.shieldType.value = 'upperNet'
    const wrapper = mountShieldType()
    await flushPromises()
    await wrapper.get('input[name="provider-top"][value="customer"]').setValue(true)
    expect(wrapper.find('#heightTopPartCustom').exists()).toBe(true)
    await wrapper.get('input[name="provider-top"][value="executor"]').setValue(true)
    expect(wrapper.findAll('.grille-net-card')).toHaveLength(2)
    await wrapper.get('input[value="sideNet"]').setValue(true)
    await flushPromises()
    expect(wrapper.findAll('.grille-net-card')).toHaveLength(2)
    wrapper.unmount()
  })

  it.each([
    ['upperNet', 'heightTopPart', 'assortmentHeightUpperNetId'],
    ['lowerNet', 'heightLowerPart', 'assortmentHeightLowerNetId'],
    ['sideNet', 'widthSidePart', 'assortmentSideGrilleNetId'],
  ] as const)('restores %s by ID while preserving historical size', async (subtype, sizeField, idField) => {
    const calc = useCalculation()
    calc.shieldType.value = subtype
    calc[sizeField].value = '275'
    calc[idField].value = 45
    const wrapper = mountShieldType()
    await flushPromises()
    expect(wrapper.get('.grille-net-card.card-selected').text()).toContain('Произвольная подпись 999')
    expect(calc[sizeField].value).toBe('275')
    expect(calc[idField].value).toBe(45)
    wrapper.unmount()
  })

  it('shows catalog load error and retries without losing saved selection', async () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.mocked(getNets).mockRejectedValueOnce(new Error('offline'))
    const calc = useCalculation()
    calc.shieldType.value = 'upperNet'
    calc.heightTopPart.value = '150'
    calc.assortmentHeightUpperNetId.value = 31
    const wrapper = mountShieldType()
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Не удалось загрузить список сеток')
    expect(calc.assortmentHeightUpperNetId.value).toBe(31)
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.get('.grille-net-card.card-selected').text()).toContain('Сетка 150')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    wrapper.unmount()
    warning.mockRestore()
  })

  it('does not save unresolved active side; explicit repair keeps subtype, size, net and provider', async () => {
    const calc = useCalculation()
    calc.shieldType.value = 'sideNet'
    calc.grilleLocation.value = ''
    calc.widthSidePart.value = '150'
    calc.assortmentSideGrilleNetId.value = 31
    calc.netWidthProviderSide.value = 'executor'
    calc.priceRetail.value = '1000'
    const wrapper = mountShieldType()
    await flushPromises()
    expect(saveWicketData).not.toHaveBeenCalled()
    expect(recalculate).not.toHaveBeenCalled()
    expect(wrapper.get('img[alt="Сетка сбоку"]').attributes('src')).toContain('/w_v_1.4_z.png')
    expect(calc.widthSidePart.value).toBe('150')
    expect(calc.assortmentSideGrilleNetId.value).toBe(31)
    expect(await validateBeforeLeave(wrapper)).toBe(false)
    await wrapper.find('input[value="hinge"]').setValue(true)
    await flushPromises()
    expect(calc.shieldType.value).toBe('sideNet')
    expect(await validateBeforeLeave(wrapper)).toBe(true)
    expect(calc.grilleLocation.value).toBe('hinge')
    expect(calc.widthSidePart.value).toBe('150')
    expect(calc.assortmentSideGrilleNetId.value).toBe(31)
    expect(calc.netWidthProviderSide.value).toBe('executor')
    expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ grilleSideCode: 'hinge' }))
    expect(vi.mocked(saveWicketData).mock.lastCall?.[0]).not.toHaveProperty('grilleLocation')
    expect(wrapper.get('img[alt="Сетка сбоку"]').attributes('src')).toContain('/w_v_1.4_p.png')

    await wrapper.get('input[value="noNet"]').setValue(true)
    await flushPromises()
    expect(wrapper.get('img[alt="Сетка сбоку"]').attributes('src')).toContain('/w_v_1.4_z.png')
    expect(await validateBeforeLeave(wrapper)).toBe(true)
    expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ grilleSideCode: null }))
    await wrapper.get('input[value="sideNet"]').setValue(true)
    await flushPromises()
    expect(await validateBeforeLeave(wrapper)).toBe(false)
    wrapper.unmount()
  })

  it('explicitly clears side property when selecting a shape without side nets', async () => {
    const calc = useCalculation()
    calc.grilleLocation.value = ''
    const wrapper = mountShieldType()
    await flushPromises()
    expect(await validateBeforeLeave(wrapper)).toBe(true)
    expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ grilleSideCode: null }))
    expect(vi.mocked(saveWicketData).mock.lastCall?.[0]).not.toHaveProperty('grilleLocation')
    wrapper.unmount()
  })

  it('does not save, calculate or clear nets for unresolved hydrated subtype', async () => {
    const calc = useCalculation()
    calc.shieldType.value = ''
    calc.heightTopPart.value = '150'
    calc.assortmentHeightUpperNetId.value = 31
    const wrapper = mountShieldType()
    await flushPromises()
    expect(saveWicketData).not.toHaveBeenCalled()
    expect(calc.shieldType.value).toBe('')
    expect(calc.heightTopPart.value).toBe('150')
    expect(calc.assortmentHeightUpperNetId.value).toBe(31)
    expect(await validateBeforeLeave(wrapper)).toBe(false)
    expect(saveWicketData).not.toHaveBeenCalled()
    await wrapper.find('input[value="upperNet"]').setValue(true)
    await flushPromises()
    expect(await validateBeforeLeave(wrapper)).toBe(true)
    expect(calc.shieldType.value).toBe('upperNet')
    expect(calc.heightTopPart.value).toBe('150')
    expect(calc.assortmentHeightUpperNetId.value).toBe(31)
    expect(saveWicketData).toHaveBeenCalled()
    wrapper.unmount()
  })

  it.each([['right', 'g'], ['left', 'v']] as const)('chooses images from %s hinge property, never opening ID', async (hingeSide, suffix) => {
    const calc = useCalculation()
    calc.openingOptionId.value = 819
    calc.openingOrientation.value = { opensOutward: false, hingeSide }
    const wrapper = mountShieldType()
    await flushPromises()
    expect(wrapper.find('img[alt="Без сеток"]').attributes('src')).toContain(`/w_${suffix}_1.1.png`)
    wrapper.unmount()
  })

  it('does not guess image direction without opening properties', async () => {
    const calc = useCalculation()
    calc.openingOptionId.value = 1
    calc.openingOrientation.value = null
    const wrapper = mountShieldType()
    await flushPromises()
    expect(wrapper.find('img[alt="Без сеток"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('rejects an invalid visible upper mesh and blocks Next', async () => {
    const calc = useCalculation()
    calc.shieldType.value = 'upperNet'
    calc.heightTopPart.value = '0'
    const wrapper = mountShieldType()
    await flushPromises()
    vi.mocked(saveWicketData).mockClear()

    expect(await validateBeforeLeave(wrapper)).toBe(false)
    await flushPromises()
    expect(wrapper.findAll('[role=alert]').map(alert => alert.text())).toContain('Выберите сетку верхней части')
    expect(saveWicketData).not.toHaveBeenCalled()
    await getNextButton(wrapper).trigger('click')
    expect(wrapper.emitted('next')).toBeUndefined()
  })

  it('saves valid upper mesh and emits Next once', async () => {
    const calc = useCalculation()
    calc.shieldType.value = 'upperNet'
    calc.heightTopPart.value = '150'
    calc.assortmentHeightUpperNetId.value = 31
    const wrapper = mountShieldType()
    await flushPromises()
    vi.mocked(saveWicketData).mockClear()

    expect(await validateBeforeLeave(wrapper)).toBe(true)
    expect(saveWicketData).toHaveBeenCalledTimes(1)
    await getNextButton(wrapper).trigger('click')
    await flushPromises()
    expect(wrapper.emitted('next')).toHaveLength(1)
  })

  it('explicitly clears the upper net assortment when the customer provides it', async () => {
    const calc = useCalculation()
    calc.shieldType.value = 'upperNet'
    calc.heightTopPart.value = '150'
    calc.netWidthProviderTop.value = 'customer'
    calc.assortmentHeightUpperNetId.value = 31

    const wrapper = mountShieldType()
    await flushPromises()

    expect(saveWicketData).not.toHaveBeenCalled()
    await wrapper.get('#customerNetNote').setValue('Сетка заказчика')
    expect(await validateBeforeLeave(wrapper)).toBe(true)
    expect(vi.mocked(saveWicketData).mock.lastCall?.[0]).toMatchObject({
      netWidthProviderTop: 'customer',
      assortmentHeightUpperNetId: null,
    })
    wrapper.unmount()
  })

  it('allows only one Next attempt while saving and rejects an overlapping guard call', async () => {
    const calc = useCalculation()
    calc.shieldType.value = 'upperNet'
    calc.heightTopPart.value = '150'
    calc.assortmentHeightUpperNetId.value = 31
    const wrapper = mountShieldType()
    await flushPromises()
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

  it('places Type 5 between Type 2 and Type 3', async () => {
    const wrapper = mountShieldType()
    await flushPromises()

    expect(wrapper.findAll('.shield-grid input').map(input => input.attributes('value'))).toEqual([
      'noNet',
      'lowerNet',
      'upperNet',
      'upperAndLowerNet',
      'sideNet',
    ])
    expect(wrapper.findAll('.shield-grid img').map(image => image.attributes('alt'))).toEqual([
      'Без сеток',
      'Сетка снизу',
      'Сетка сверху',
      'Сетка снизу и сверху',
      'Сетка сбоку',
    ])
    wrapper.unmount()
  })

  it('keeps upper mesh and clears stale lower and side values on selection', async () => {
    const calc = useCalculation()
    calc.shieldType.value = 'upperAndLowerNet'
    calc.heightTopPart.value = '150'
    calc.assortmentHeightUpperNetId.value = 31
    calc.heightLowerPart.value = '200'
    calc.assortmentHeightLowerNetId.value = 32
    calc.widthSidePart.value = '100'
    calc.assortmentSideGrilleNetId.value = 33

    const wrapper = mountShieldType()
    await flushPromises()
    vi.mocked(saveWicketData).mockClear()

    expect(wrapper.find('input[value="upperNet"]').exists()).toBe(true)
    await wrapper.get('input[value="upperNet"]').setValue(true)
    await flushPromises()

    expect(wrapper.text()).toContain('Выберите сетку верхней части')
    expect(wrapper.text()).not.toContain('Высота сетки нижней части')
    expect(wrapper.text()).not.toContain('Ширина сетки боковой решётки')
    expect(wrapper.get('img[alt="Сетка сверху"]').attributes('src')).toMatch(/\/img\/wicket\/type1\/w_[gv]_1\.5\.png$/)
    expect(saveWicketData).not.toHaveBeenCalled()
    expect(await validateBeforeLeave(wrapper)).toBe(true)
    expect(vi.mocked(saveWicketData).mock.lastCall?.[0]).toMatchObject({
      shieldType: 'upperNet',
      heightTopPart: '150',
      heightLowerPart: '0',
      widthSidePart: '0',
      netWidthProviderTop: 'executor',
      assortmentHeightUpperNetId: 31,
    })
    const payload = vi.mocked(saveWicketData).mock.lastCall?.[0]
    expect(payload?.netWidthProviderLower).toBeUndefined()
    expect(payload?.netWidthProviderSide).toBeUndefined()
    expect(payload?.assortmentHeightLowerNetId).toBeUndefined()
    expect(payload?.assortmentSideGrilleNetId).toBeUndefined()
    expect(calc.heightLowerPart.value).toBe('')
    expect(calc.widthSidePart.value).toBe('')
    wrapper.unmount()
  })

  it('restores Type 5 upper mesh and uses the shared preview directory for another model', async () => {
    const calc = useCalculation()
    calc.modelId.value = '9'
    calc.shieldType.value = 'upperNet'
    calc.heightTopPart.value = '150'
    calc.assortmentHeightUpperNetId.value = 31
    calc.netWidthProviderTop.value = 'executor'

    const wrapper = mountShieldType()
    await flushPromises()

    expect((wrapper.get('input[value="upperNet"]').element as HTMLInputElement).checked).toBe(true)
    expect(wrapper.text()).toContain('Выберите сетку верхней части')
    expect(wrapper.find('#heightTopPart').exists()).toBe(false)
    expect(wrapper.find('.grille-net-card.card-selected')?.text()).toContain('Сетка 150')
    expect(calc.heightTopPart.value).toBe('150')
    expect(wrapper.get('img[alt="Сетка сверху"]').attributes('src')).toMatch(/\/img\/wicket\/type1\/w_[gv]_1\.5\.png$/)
    expect(saveWicketData).not.toHaveBeenCalled()
    expect(await validateBeforeLeave(wrapper)).toBe(true)
    expect(vi.mocked(saveWicketData).mock.lastCall?.[0]).toMatchObject({
      shieldType: 'upperNet',
      heightTopPart: '150',
      assortmentHeightUpperNetId: 31,
    })
    wrapper.unmount()
  })
})

it('blocks failed shield geometry saves and clears stale type3 laying on every retry', async () => {
  setActivePinia(createPinia())
  const calc = useCalculation(); calc.reset(); calc.orderId.value = calc.number.value = 42; calc.productRowId.value = 7; calc.modelId.value = '3'
  calc.shieldType.value = 'noNet'; calc.layingFacadeCode.value = 'gap'; calc.layingYardCode.value = 'gap'; calc.gapName.value = 17; calc.gapId.value = 2; calc.numberOfSticks.value = 6; calc.gapYardMm.value = 17; calc.numberOfSticksYard.value = 7; calc.yardTrimCode.value = 'edge'; calc.priceRetail.value = '100'
  vi.mocked(saveWicketData).mockReset().mockResolvedValue(undefined as never); vi.mocked(recalculate).mockClear()
  const wrapper = mountShieldType(); await flushPromises()
  vi.mocked(saveWicketData).mockRejectedValue(new Error('network')); vi.mocked(recalculate).mockClear()
  await wrapper.get('input[type="radio"][value="sideNet"]').setValue(); await flushPromises()
  await wrapper.get('input[name="provider-side"][value="customer"]').setValue()
  await wrapper.get('#widthSidePartCustom').setValue('300')
  await wrapper.get('#customerNetNote').setValue('Сетка заказчика')
  expect(await validateBeforeLeave(wrapper)).toBe(false)
  expect(wrapper.text()).toContain('Не удалось сохранить щит')
  expect(recalculate).not.toHaveBeenCalled()
  expect(calc.yardTrimCode.value).toBe('edge')
  const cleared = { gapId: null, gapName: null, numberOfSticks: null, layingFacadeCode: null, layingYardCode: null, gapYardMm: null, numberOfSticksYard: null, yardTrimCode: null }
  expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ widthSidePart: 300, ...cleared }))
  vi.mocked(saveWicketData).mockResolvedValue(undefined as never)
  expect(await validateBeforeLeave(wrapper)).toBe(true)
  expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining(cleared))
  expect(calc.gapName.value).toBeNull(); expect(calc.yardTrimCode.value).toBeNull()
  wrapper.unmount()
})

it('retains type3 laying when shield geometry is unchanged', async () => {
  setActivePinia(createPinia())
  const calc = useCalculation(); calc.reset(); calc.orderId.value = calc.number.value = 42; calc.productRowId.value = 7; calc.modelId.value = '3'
  calc.shieldType.value = 'noNet'; calc.gapName.value = 17; calc.yardTrimCode.value = 'edge'
  vi.mocked(saveWicketData).mockReset().mockResolvedValue(undefined as never)
  const wrapper = mountShieldType(); await flushPromises()
  expect(await validateBeforeLeave(wrapper)).toBe(true)
  expect(vi.mocked(saveWicketData).mock.calls[vi.mocked(saveWicketData).mock.calls.length - 1]?.[0]).not.toHaveProperty('yardTrimCode')
  expect(calc.yardTrimCode.value).toBe('edge'); expect(calc.gapName.value).toBe(17)
  wrapper.unmount()
})
