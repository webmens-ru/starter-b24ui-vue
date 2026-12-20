import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import LockType from './LockType.vue'
import { useCalculation } from '../../composables/useCalculation'

const apiMocks = vi.hoisted(() => ({
  getLocks: vi.fn(),
  getPensByLock: vi.fn(),
  saveWicketData: vi.fn(),
  recalculate: vi.fn(),
}))

vi.mock('../../app/api/wicket', () => apiMocks)

const lockSet7 = {
  id: 7,
  marking: 'Комплект механический чёрный',
  imageUrls: [],
  components: [
    { id: 701, name: 'Корпус чёрный', imageUrls: ['/uploads/material-items/701/images/front.jpg'] },
    { id: 702, name: 'Ответная планка', imageUrls: [] },
  ],
}

const lockSet8 = {
  id: 8,
  marking: 'Комплект механический белый',
  imageUrls: [],
  components: [
    { id: 801, name: 'Корпус белый', imageUrls: ['/uploads/material-items/801/images/front.jpg'] },
  ],
}

function mountLockType() {
  return mount(LockType, {
    global: { stubs: { B24Button: { props: ['label'], template: '<button>{{ label }}</button>' }, B24SelectMenu: true, teleport: true } },
  })
}

describe('LockType', () => {
  let calc: ReturnType<typeof useCalculation>

  beforeEach(() => {
    sessionStorage.clear();
    vi.clearAllMocks()
    setActivePinia(createPinia())
    calc = useCalculation()
    calc.reset()
    calc.modelId.value = '2'
    calc.number.value = 42
    calc.productRowId.value = 7
    calc.accessoryCompositionLockVersion.value = 1
    apiMocks.getLocks.mockResolvedValue({ items: [lockSet7, lockSet8] })
    apiMocks.getPensByLock.mockResolvedValue({ items: [] })
    apiMocks.saveWicketData.mockResolvedValue(undefined)
    apiMocks.recalculate.mockResolvedValue({ priceDealer: 0, priceRetail: 0 })
  })

  it('blocks forward navigation until the selected lock set is saved and allows going back', async () => {
    const wrapper = mountLockType()
    await flushPromises()
    const next = wrapper.findAll('button').find(button => button.text() === 'Далее')!
    await next.trigger('click')
    expect(wrapper.emitted('next')).toBeUndefined()
    expect(wrapper.get('[role="alert"]').text()).toBe('Выберите комплект замка.')
    expect(wrapper.vm.validateBeforeLeave('back')).toBe(true)

    let finishSave!: () => void
    apiMocks.saveWicketData.mockReturnValueOnce(new Promise<void>(resolve => { finishSave = resolve }))
    await wrapper.get('input[value="7"]').setValue(true)
    await next.trigger('click')
    expect(wrapper.emitted('next')).toBeUndefined()

    finishSave()
    await flushPromises()
    expect(wrapper.emitted('next')).toHaveLength(1)
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('preserves a migrated primary handle on mount and clears it only for a changed lock set', async () => {
    calc.lockSetId.value = 7
    calc.lockPenMaterialItemId.value = 100007
    calc.lockPenId.value = 7
    calc.lockPenColorId.value = 91
    const wrapper = mountLockType()
    await flushPromises()
    expect(calc.lockPenMaterialItemId.value).toBe(100007)
    expect(calc.lockPenColorId.value).toBe(91)
    expect(apiMocks.getPensByLock).not.toHaveBeenCalled()
    await wrapper.findAll('input[type="checkbox"]')[1]!.setValue(true)
    expect(apiMocks.saveWicketData).not.toHaveBeenCalled()
    await wrapper.findAll('button').find(button => button.text() === 'Далее')!.trigger('click')
    await flushPromises()
    expect(calc.lockPenMaterialItemId.value).toBeNull()
    expect(calc.lockPenColorId.value).toBeNull()
    expect(apiMocks.saveWicketData).toHaveBeenCalledWith(expect.objectContaining({ lockPenMaterialItemId: null }))
    wrapper.unmount()
  })

  it('shows kit cost separately from installation and hides unavailable financial fields', async () => {
    apiMocks.getLocks.mockResolvedValue({ items: [{ ...lockSet7, price: 1250.5 }, { ...lockSet8, price: 0 }] })
    const wrapper = mountLockType()
    await flushPromises()
    expect(wrapper.get('[data-lock-price="7"]').text().replace(/\s/g, ' ')).toBe('1 250,50 ₽')
    expect(wrapper.get('[data-lock-price="8"]').text().replace(/\s/g, ' ')).toBe('0,00 ₽')
    expect(wrapper.findAll('tbody tr[data-lock-id]').map(row => row.attributes('data-lock-id'))).toEqual(['7', '8'])
    await wrapper.get('th[aria-sort="descending"] button').trigger('click')
    expect(wrapper.findAll('tbody tr[data-lock-id]').map(row => row.attributes('data-lock-id'))).toEqual(['8', '7'])
    wrapper.unmount()
    setActivePinia(createPinia())
    useCalculation().modelId.value = '2'
    apiMocks.getLocks.mockResolvedValue({ items: [lockSet7] })
    const hidden = mountLockType()
    await flushPromises()
    expect(hidden.find('[data-lock-price]').exists()).toBe(false)
    hidden.unmount()
  })

  it('shows checkboxes and only checks the active lock set', async () => {
    calc.lockSetId.value = 7
    const wrapper = mountLockType()
    await flushPromises()
    const first = wrapper.get<HTMLInputElement>('input[type="checkbox"][value="7"]')
    const second = wrapper.get<HTMLInputElement>('input[type="checkbox"][value="8"]')
    expect(first.element.checked).toBe(true)

    await second.setValue(true)
    await flushPromises()
    expect(first.element.checked).toBe(false)
    expect(second.element.checked).toBe(true)
    expect(calc.lockSetId.value).toBe(7)

    await second.setValue(false)
    expect(second.element.checked).toBe(true)
    expect(calc.lockSetId.value).toBe(7)
  })

  it('filters by kit name without changing the saved selection', async () => {
    calc.lockSetId.value = 7
    const wrapper = mountLockType()
    await flushPromises()
    const filter = wrapper.getComponent({ name: 'MaterialFilterMenu' })
    expect(filter.props('options')).toEqual([
      { id: '7', name: expect.stringContaining('чёрный') },
      { id: '8', name: expect.stringContaining('белый') },
    ])

    filter.vm.$emit('update:modelValue', ['8'])
    await wrapper.vm.$nextTick()
    expect(wrapper.findAll('tbody tr[data-lock-id]').map(row => row.attributes('data-lock-id'))).toEqual(['8'])
    expect(calc.lockSetId.value).toBe(7)
    expect(apiMocks.saveWicketData).not.toHaveBeenCalled()

    filter.vm.$emit('update:modelValue', [])
    await wrapper.vm.$nextTick()
    expect(wrapper.findAll('tbody tr[data-lock-id]')).toHaveLength(2)
    expect(wrapper.get<HTMLInputElement>('input[value="7"]').element.checked).toBe(true)
  })

  it('opens the composition directly below a kit without selecting it', async () => {
    const wrapper = mountLockType()
    await flushPromises()
    expect(wrapper.get('thead').text()).toContain('Комплектация')
    const row = wrapper.get('tr[data-lock-id="7"]')
    const toggle = row.get('button[aria-expanded]')
    expect(toggle.text()).toBe('2')

    await toggle.trigger('click')
    expect(toggle.attributes('aria-expanded')).toBe('true')
    expect(row.element.nextElementSibling?.textContent).toContain('Ответная планка')
    expect(row.element.nextElementSibling?.textContent).not.toContain('Корпус белый')
    expect(calc.lockSetId.value).toBeNull()
    expect(apiMocks.saveWicketData).not.toHaveBeenCalled()

    await toggle.trigger('click')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(row.element.nextElementSibling?.getAttribute('data-lock-id')).toBe('8')
  })

  it('selects a set and saves cleared legacy handle fields', async () => {
    const wrapper = mountLockType()
    await flushPromises()

    await wrapper.find('input[type="checkbox"][value="7"]').setValue(true)
    expect(apiMocks.saveWicketData).not.toHaveBeenCalled()
    await wrapper.findAll('button').find(button => button.text() === 'Далее')!.trigger('click')
    await flushPromises()

    expect(wrapper.text()).not.toContain('Корпус чёрный')
    expect(wrapper.text()).not.toContain('Ответная планка')
    expect(wrapper.text()).not.toContain('Цвет ручки')
    expect(wrapper.findAll('input[type="checkbox"]')).toHaveLength(2)
    expect(apiMocks.getPensByLock).not.toHaveBeenCalled()
    expect(apiMocks.saveWicketData).toHaveBeenCalledWith(expect.objectContaining({
      lockSetId: 7,
      lockPenId: null,
      lockPenColorId: null,
    }))
  })

  it('renders only the expanded set components and explains an empty composition', async () => {
    const wrapper = mountLockType()
    await flushPromises()

    await wrapper.get('tr[data-lock-id="8"] button[aria-expanded]').trigger('click')

    expect(wrapper.text()).toContain('Корпус белый')
    expect(wrapper.text()).not.toContain('Корпус чёрный')
    expect(wrapper.text()).not.toContain('Ответная планка')

    apiMocks.getLocks.mockResolvedValueOnce({
      items: [{ ...lockSet7, components: [] }, lockSet8],
    })
    wrapper.unmount()
    setActivePinia(createPinia())
    calc = useCalculation()
    calc.modelId.value = '2'
    calc.number.value = 42
    calc.productRowId.value = 7
    const emptyWrapper = mountLockType()
    await flushPromises()
    const emptyToggle = emptyWrapper.get('tr[data-lock-id="7"] button[aria-expanded]')
    expect(emptyToggle.text()).toBe('0')
    await emptyToggle.trigger('click')

    expect(emptyWrapper.text()).toContain('Состав комплекта не указан')
  })

  it('opens the compact gallery with all component photos without selecting a set', async () => {
    const photos = ['/lock/one.jpg', '/lock/two.jpg', '/lock/three.jpg']
    apiMocks.getLocks.mockResolvedValueOnce({ items: [lockSet7, {
      ...lockSet8, imageUrls: [photos[0]!],
      components: [{ ...lockSet8.components[0]!, imageUrls: photos }],
    }] })
    const wrapper = mountLockType()
    await flushPromises()
    const row = wrapper.get('tr[data-lock-id="8"]')
    const button = row.get('button[aria-label^="Открыть галерею"]')
    expect(button.text()).toContain('3 фото')
    await button.trigger('click')
    expect(row.get('dialog[open] img').attributes('src')).toBe(photos[0])
    await row.get('dialog[open]').findAll('button').find(button => button.text() === 'Следующее')!.trigger('click')
    expect(row.get('dialog img').attributes('src')).toBe(photos[1])
    expect(wrapper.find('input:checked').exists()).toBe(false)
    expect(apiMocks.saveWicketData).not.toHaveBeenCalled()
    await row.get('[aria-label="Закрыть просмотр"]').trigger('click')
    await row.trigger('click')
    expect(row.get<HTMLInputElement>('input').element.checked).toBe(false)
    await row.get('input').setValue(true)
    expect(row.get<HTMLInputElement>('input').element.checked).toBe(true)
    expect(wrapper.text()).not.toContain('Корпус белый')
    wrapper.unmount()
  })

  it('reuses a successfully loaded catalog when the lock step mounts again', async () => {
    const firstWrapper = mountLockType()
    await flushPromises()
    firstWrapper.unmount()

    mountLockType()
    await flushPromises()

    expect(apiMocks.getLocks).toHaveBeenCalledTimes(1)
  })

  it('reconciles a loaded set from the catalog and refreshes only its summary without saving', async () => {
    calc.loadFromApi({
      orderId: 42,
      productRowId: 7,
      modelId: '2',
      lockSetId: 7,
      typeLock: 'Устаревшее имя комплекта',
      lockPenId: 3,
      lockPenColor: 'Старый цвет ручки',
      lockPenColorId: 5,
    })
    const wrapper = mountLockType()

    await flushPromises()

    expect(wrapper.find('input[type="checkbox"][value="7"]:checked').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('Корпус чёрный')
    expect(calc.typeLock.value).toBe(lockSet7.marking)
    expect(calc.lockPenId.value).toBeNull()
    expect(calc.lockPenColorId.value).toBeNull()
    expect(calc.lockPenColor.value).toBe('')
    expect(calc.data.value.find(block => block.blockName === 'Замок')?.params).toContainEqual({
      paramCode: 'lockType', name: 'Тип замка',
      value: lockSet7.marking,
    })
    expect(calc.data.value.flatMap(block => block.params)).not.toContainEqual({
      paramCode: 'penColor', name: 'Цвет ручки',
      value: 'Старый цвет ручки',
    })
    expect(apiMocks.saveWicketData).not.toHaveBeenCalled()
    expect(apiMocks.recalculate).not.toHaveBeenCalled()
  })

  it('restores the previous set without recalculation when save is rejected', async () => {
    calc.lockSetId.value = 7
    calc.typeLock.value = lockSet7.marking
    calc.priceRetail.value = 100
    const wrapper = mountLockType()
    await flushPromises()

    apiMocks.saveWicketData.mockRejectedValueOnce(new Error('rejected'))
    apiMocks.recalculate.mockClear()

    await wrapper.find('input[type="checkbox"][value="8"]').setValue(true)
    expect(apiMocks.saveWicketData).not.toHaveBeenCalled()
    await wrapper.findAll('button').find(button => button.text() === 'Далее')!.trigger('click')
    await flushPromises()

    expect(calc.lockSetId.value).toBe(7)
    expect(calc.typeLock.value).toBe(lockSet7.marking)
    expect(calc.lockPenId.value).toBeNull()
    expect(calc.lockPenColorId.value).toBeNull()
    expect(calc.lockPenColor.value).toBe('')
    expect(wrapper.find('input[type="checkbox"][value="8"]:checked').exists()).toBe(true)
    expect(apiMocks.getPensByLock).not.toHaveBeenCalled()
    expect(apiMocks.saveWicketData).toHaveBeenCalledTimes(1)
    expect(apiMocks.recalculate).not.toHaveBeenCalled()
  })
})
