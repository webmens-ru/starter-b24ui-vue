/**
 * Тесты передачи данных на бэк через saveWicketData.
 * Проверяем, что компоненты вызывают saveWicketData с корректным payload.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { createPinia, setActivePinia } from 'pinia'
import { useCalculation } from '../../composables/useCalculation'
import FillSide from './type1/FillSide.vue'
import T6FillSide from './type6/T6FillSide.vue'
import T7FillSide from './type7/T7FillSide.vue'
import T8FillSide from './type8/T8FillSide.vue'
import T9FillSide from './type9/T9FillSide.vue'
import T10FillSide from './type10/T10FillSide.vue'
import T11FillSide from './type11/T11FillSide.vue'
import IsTherelock from './IsTherelock.vue'
import LockType from './LockType.vue'
import Pen from './Pen.vue'
import ShieldType from './ShieldType.vue'

it('does not preselect a manufacturer for invalid stored root lock roles', async () => {
  setActivePinia(createPinia())
  const calc = useCalculation()
  calc.loadFromApi({ lockSetId: 7, providesLockCode: 'unknown', lockInstallerCode: 'unknown' })
  const wrapper = mount(IsTherelock, { global: { stubs: ['B24Button'] } })
  await flushPromises()
  expect(wrapper.find('input[name="providesLock"]:checked').exists()).toBe(false)
  expect(wrapper.find('input[name="lockInstaller"]:checked').exists()).toBe(false)
  wrapper.unmount()
})

const testRouter = createRouter({
  history: createMemoryHistory(),
  routes: [{ path: '/', component: { template: '<div/>' } }],
})

vi.mock('../../app/api/wicket', () => ({
  saveWicketData: vi.fn().mockResolvedValue(undefined),
  saveWicketAccessoryComposition: vi.fn().mockImplementation(async (payload: { lockVersion: number }) => ({
    lockVersion: payload.lockVersion + 1,
    lockComponents: [], skud: [], doorClosers: [], bumpers: [],
    orderTotals: { priceRetail: 0, priceDealer: 0 },
  })),
  recalculate: vi.fn().mockResolvedValue({ priceDealer: 10000, priceRetail: 13500 }),
  saveOrderData: vi.fn().mockResolvedValue(undefined),
  saveClientInfo: vi.fn().mockResolvedValue(undefined),
  getAssortmentStolb: vi.fn().mockResolvedValue({ assortmentPipe: [] }),
  getPolozhenieJumper: vi.fn().mockResolvedValue({ availablePolozheniyeJumper: [] }),
  getAssortmentJumper: vi.fn().mockResolvedValue({ assortmentJumper: [] }),
  getColorShield: vi.fn().mockResolvedValue({ colorShield: [] }),
  getNets: vi.fn().mockResolvedValue({ items: [] }),
  getNetsByWidth: vi.fn().mockResolvedValue({ items: [] }),
  getFilterOptions: vi.fn().mockResolvedValue({}),
  getSidingTable: vi.fn().mockResolvedValue({ table: [], pagination: {} }),
  getProfnastilTable: vi.fn().mockResolvedValue({ table: [], pagination: {} }),
  getLocks: vi.fn().mockResolvedValue({
    items: [
      { id: 1, marking: 'Первый замок', imageUrls: [], components: [] },
      { id: 7, marking: 'Сохранённый замок', imageUrls: [], components: [
        { id: 701, name: 'Сохранённый корпус', imageUrls: [] },
      ] },
    ],
  }),
  getPensByLock: vi.fn().mockResolvedValue({
    items: [
      { id: 1, marking: 'Первая ручка', colors: [{ id: 1, name: 'Первый цвет' }], imageUrls: [] },
      { id: 3, marking: 'Сохранённая ручка', colors: [{ id: 5, name: 'Сохранённый цвет' }], imageUrls: [] },
    ],
  }),
  getAdditionalPens: vi.fn().mockResolvedValue({
    items: [
      { id: 1, marking: 'Первая доп. ручка', colors: [{ id: 1, name: 'Первый цвет' }], imageUrls: [] },
      { id: 9, marking: 'Сохранённая доп. ручка', colors: [{ id: 6, name: 'Сохранённый цвет' }], imageUrls: [] },
    ],
  }),
  getAddressSuggestions: vi.fn().mockResolvedValue({ suggestions: [] }),
  createOrder: vi.fn().mockResolvedValue({ orderId: 42, companyId: null, managerId: 1 }),
  loadWicketData: vi.fn().mockResolvedValue({}),
  createWicketMainMenu: vi.fn().mockResolvedValue(undefined),
  finalCalculate: vi.fn().mockResolvedValue({ priceDealer: '15000', priceRetail: '22500' }),
  deleteCalculation: vi.fn().mockResolvedValue(undefined),
}))

const { saveWicketData, saveWicketAccessoryComposition, recalculate, getColorShield, getNets } = await import('../../app/api/wicket')

describe('saveWicketData — данные передаются на бэк', () => {
  let calc: ReturnType<typeof useCalculation>

  beforeEach(async () => {
    setActivePinia(createPinia())
    calc = useCalculation()
    calc.reset()
    calc.modelId.value = '1'
    calc.number.value = 42
    calc.productRowId.value = 7
    calc.accessoryCompositionLockVersion.value = 1
    vi.mocked(saveWicketData).mockClear()
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('FillSide передаёт fillSide и materialFacadeGlob', async () => {
    const wrapper = mount(FillSide, {
      global: {
        plugins: [testRouter],
        stubs: ['B24Button'],
      },
    })

    await flushPromises()
    expect(saveWicketData).not.toHaveBeenCalled()
    await wrapper.findAll('button').find(button => button.text() === 'Далее')!.trigger('click')
    await flushPromises()

    expect(saveWicketData).toHaveBeenCalled()
    const payload = vi.mocked(saveWicketData).mock.calls[0][0]

    expect(payload).toMatchObject({
      orderId: 42,
      modelId: '1',
      reachedStep: 'page2',
      fillSide: 1,
      materialFacadeGlob: 'siding',
      materialYardGlob: null,
    })
  })

  it.each([
    ['6', 'louver', T6FillSide],
    ['7', 'siding', T7FillSide],
    ['8', 'sheet', T8FillSide],
    ['9', 'profnastil', T9FillSide],
    ['10', 'profnastil', T10FillSide],
    ['11', 'profnastil', T11FillSide],
  ] as const)('sends valid single-side filling for model %s only on Next', async (modelId, group, step) => {
    sessionStorage.clear()
    calc.modelId.value = modelId
    calc.fillSide.value = 2
    calc.materialFacadeGlob.value = group
    calc.materialYardGlob.value = 'siding'
    calc.idYard.value = 17
    calc.manufacturerYardId.value = 4
    calc.colorYardId.value = 9

    const wrapper = mount(step, { global: { plugins: [testRouter], stubs: ['B24Button'] } })
    await flushPromises()
    expect(saveWicketData).not.toHaveBeenCalled()
    await wrapper.get('input[name="fillingSideCount"][value="1"]').setValue(true)
    await wrapper.get('input[name="providesMaterial"][value="customer"]').setValue(true)
    const next = wrapper.findAll('button').find(button => button.text() === 'Далее')!
    expect(next.attributes('disabled')).toBeDefined()
    await wrapper.get('#customerFillingNote').setValue('  Материал привезёт заказчик  ')
    expect(next.attributes('disabled')).toBeUndefined()
    expect(calc.idYard.value).toBe(17)
    expect(calc.providesMaterial.value).toBe('manufacturer')
    expect(saveWicketData).not.toHaveBeenCalled()

    await next.trigger('click')
    await flushPromises()
    expect(wrapper.emitted('next')).toHaveLength(1)
    expect(saveWicketData).toHaveBeenCalledTimes(1)
    expect(saveWicketData).toHaveBeenCalledWith(expect.objectContaining({
      modelId, reachedStep: 'page2', fillSide: 1, materialFacadeGlob: group, materialYardGlob: null,
      idYard: null, manufacturerYardId: null, colorYardId: null, providesMaterial: 'customer',
      customerSidingNote: 'Материал привезёт заказчик',
    }))
    expect(calc.idYard.value).toBe('')
    expect(calc.manufacturerYardId.value).toBeNull()
    expect(calc.colorYardId.value).toBeNull()
    wrapper.unmount()
  })

  it('FillSide при "Две стороны" передаёт materialYardGlob', async () => {
    calc.fillSide.value = 2
    calc.materialYardGlob.value = 'profnastil'

    const wrapper = mount(FillSide, {
      global: {
        plugins: [testRouter],
        stubs: ['B24Button'],
      },
    })

    await flushPromises()
    expect(saveWicketData).not.toHaveBeenCalled()
    await wrapper.findAll('button').find(button => button.text() === 'Далее')!.trigger('click')
    await flushPromises()

    const payload = vi.mocked(saveWicketData).mock.calls[0][0]
    expect(payload.materialYardGlob).toBe('profnastil')
  })

  it('FillSide сбрасывает все поля двора при переходе с сайдинга на профлист', async () => {
    calc.fillSide.value = 2
    calc.materialFacadeGlob.value = 'siding'
    calc.materialYardGlob.value = 'siding'
    calc.idYard.value = 17
    calc.materialYard.value = 'Бревно'
    calc.formYard.value = 'Гладкая'
    calc.thicknessYard.value = '0.45'
    calc.typeOfCoatingYard.value = 'Глянец'
    calc.manufacturerYardId.value = 4
    calc.materialSupplierYard.value = 'Двор-Профиль'
    calc.colorYardId.value = 9
    calc.colorYard.value = 'RAL 9003'

    const wrapper = mount(FillSide, {
      global: { plugins: [testRouter], stubs: ['B24Button'] },
    })
    await flushPromises()
    vi.mocked(saveWicketData).mockClear()

    await wrapper.get('input[value="profnastil"]').setValue(true)
    await flushPromises()
    expect(saveWicketData).not.toHaveBeenCalled()
    await wrapper.findAll('button').find(button => button.text() === 'Далее')!.trigger('click')
    await flushPromises()

    expect(calc.materialYardGlob.value).toBe('profnastil')
    expect({
      id: calc.idYard.value,
      manufacturerId: calc.manufacturerYardId.value,
      colorId: calc.colorYardId.value,
      material: calc.materialYard.value,
      manufacturer: calc.materialSupplierYard.value,
      color: calc.colorYard.value,
    }).toEqual({
      id: '',
      manufacturerId: null,
      colorId: null,
      material: '',
      manufacturer: '',
      color: '',
    })
    expect(vi.mocked(saveWicketData).mock.calls[0]?.[0]).toMatchObject({
      materialYardGlob: 'profnastil',
      idYard: null,
      manufacturerYardId: null,
      colorYardId: null,
      materialYard: null,
    })
  })

  it('FillSide сохраняет явные null после перехода с двух сторон на одну', async () => {
    calc.fillSide.value = 2
    calc.materialYardGlob.value = 'siding'
    calc.idYard.value = 17
    calc.materialYard.value = 'Бревно'
    calc.manufacturerYardId.value = 4
    calc.colorYardId.value = 9

    const wrapper = mount(FillSide, {
      global: { plugins: [testRouter], stubs: ['B24Button'] },
    })
    await flushPromises()
    vi.mocked(saveWicketData).mockClear()

    await wrapper.get('input[name="fillingSideCount"][value="1"]').setValue(true)
    await flushPromises()
    expect(saveWicketData).not.toHaveBeenCalled()
    await wrapper.findAll('button').find(button => button.text() === 'Далее')!.trigger('click')
    await flushPromises()

    expect(calc.materialYardGlob.value).toBeNull()
    expect(calc.idYard.value).toBe('')
    expect(calc.manufacturerYardId.value).toBeNull()
    expect(calc.colorYardId.value).toBeNull()
    expect(vi.mocked(saveWicketData).mock.calls[0]?.[0]).toMatchObject({
      fillSide: 1,
      materialYardGlob: null,
      idYard: null,
      manufacturerYardId: null,
      colorYardId: null,
      materialYard: null,
    })
  })

  it('FillSide не изменяет настроенный двор при выборе материала фасада', async () => {
    calc.fillSide.value = 2
    calc.materialFacadeGlob.value = ''
    calc.materialYardGlob.value = 'profnastil'
    calc.idYard.value = 27
    calc.materialYard.value = 'МП-10'
    calc.formYard.value = 'Трапеция'
    calc.thicknessYard.value = '0.5'
    calc.typeOfCoatingYard.value = 'Полиэстер'
    calc.manufacturerYardId.value = 14
    calc.materialSupplierYard.value = 'Сохранённый двор'
    calc.colorYardId.value = 19
    calc.colorYard.value = 'RAL 7016'

    const wrapper = mount(FillSide, {
      global: { plugins: [testRouter], stubs: ['B24Button'] },
    })
    await flushPromises()
    vi.mocked(saveWicketData).mockClear()

    await wrapper.get('input[value="siding"]').setValue(true)
    await flushPromises()
    expect(saveWicketData).not.toHaveBeenCalled()
    await wrapper.findAll('button').find(button => button.text() === 'Далее')!.trigger('click')
    await flushPromises()

    expect({
      materialGroup: calc.materialYardGlob.value,
      id: calc.idYard.value,
      material: calc.materialYard.value,
      form: calc.formYard.value,
      thickness: calc.thicknessYard.value,
      coating: calc.typeOfCoatingYard.value,
      manufacturerId: calc.manufacturerYardId.value,
      manufacturer: calc.materialSupplierYard.value,
      colorId: calc.colorYardId.value,
      color: calc.colorYard.value,
    }).toEqual({
      materialGroup: 'profnastil',
      id: 27,
      material: 'МП-10',
      form: 'Трапеция',
      thickness: '0.5',
      coating: 'Полиэстер',
      manufacturerId: 14,
      manufacturer: 'Сохранённый двор',
      colorId: 19,
      color: 'RAL 7016',
    })
    expect(vi.mocked(saveWicketData).mock.calls[0]?.[0]).toMatchObject({
      materialFacadeGlob: 'siding',
      materialYardGlob: 'profnastil',
      idYard: 27,
      manufacturerYardId: 14,
      colorYardId: 19,
    })
  })

  it('IsTherelock сохраняет root-комплект при автоматическом назначении врезки без параметра кабеля', async () => {
    calc.isThereLock.value = 1
    calc.isThereLockName.value = 'Есть'
    calc.lockSetId.value = 7
    calc.providesLock.value = 'customer'
    calc.lockInstaller.value = 'customer'
    calc.lockPenColorId.value = 7
    calc.customerLockNote.value = 'Согласовать модель замка'

    const wrapper = mount(IsTherelock, {
      global: {
        plugins: [testRouter],
        stubs: ['B24Button'],
      },
    })

    await new Promise(r => setTimeout(r, 100))

    expect(saveWicketAccessoryComposition).not.toHaveBeenCalled()
    expect(saveWicketData).not.toHaveBeenCalled()
    expect(await wrapper.vm.validateBeforeLeave()).toBe(true)
    await new Promise(r => setTimeout(r, 100))

    expect(saveWicketAccessoryComposition).not.toHaveBeenCalled()
    expect(saveWicketData).toHaveBeenCalledTimes(1)
    const payload = vi.mocked(saveWicketData).mock.calls[0][0]
    expect(payload).toMatchObject({
      orderId: 42,
      productRowId: 7,
      modelId: '1',
      lockSetId: 7,
      providesLock: 'customer',
      lockInstaller: 'manufacturer',
    })
    expect(payload).not.toHaveProperty('isThereCable')
    expect(wrapper.text()).not.toContain('Кабель для э/м замка')
    for (const key of ['isThereLock', 'isThereLockName', 'lockComponentIds', 'lockComponentsInstalled']) {
      expect(payload).not.toHaveProperty(key)
    }
  })

  it('IsTherelock берёт provider/installer из root, а не из standalone composition', async () => {
    calc.loadFromApi({
      lockSetId: 7,
      providesLock: 'Предоставляет заказчик',
      lockInstaller: 'Выполняет заказчик',
    })
    calc.applyAccessoryComposition({
      lockVersion: 1,
      lockComponents: [{ materialItemId: 701, relationRole: 'lock_component_installation' }] as never,
      skud: [], doorClosers: [], bumpers: [],
      orderTotals: { priceRetail: 0, priceDealer: 0 },
    })

    const wrapper = mount(IsTherelock, {
      global: { plugins: [testRouter], stubs: ['B24Button'] },
    })
    await new Promise(r => setTimeout(r, 100))
    vi.mocked(saveWicketAccessoryComposition).mockClear()

    expect(wrapper.find('input[name="providesLock"][value="customer"]:checked').exists()).toBe(true)
    expect(wrapper.find('input[name="lockInstaller"]').exists()).toBe(false)
    await wrapper.find('input[name="providesLock"][value="manufacturer"]').setValue()
    expect(saveWicketData).not.toHaveBeenCalled()
    await wrapper.vm.validateBeforeLeave()
    await new Promise(r => setTimeout(r, 100))

    expect(saveWicketAccessoryComposition).not.toHaveBeenCalled()
    expect(vi.mocked(saveWicketData).mock.calls[vi.mocked(saveWicketData).mock.calls.length - 1]?.[0]).toMatchObject({
      lockSetId: 7,
      providesLock: 'manufacturer',
      lockInstaller: 'manufacturer',
    })
    expect(calc.getAccessorySelections().lockComponents).toEqual([
      { role: 'lock_component', materialItemId: 701, providedByManufacturer: false, installedByManufacturer: true },
    ])
  })

  it('clears the catalog set when switching its provider to customer and preserves standalone rows', async () => {
    calc.isThereLock.value = 1
    calc.lockSetId.value = 7
    calc.providesLock.value = 'manufacturer'
    calc.lockInstaller.value = 'manufacturer'
    const wrapper = mount(IsTherelock, { global: { plugins: [testRouter], stubs: ['B24Button'] } })
    await new Promise(r => setTimeout(r, 100))
    await wrapper.find('input[name="providesLock"][value="customer"]').setValue()
    await wrapper.get('textarea#customerLockNote').setValue('Согласовать модель замка')
    await wrapper.vm.validateBeforeLeave()
    await new Promise(r => setTimeout(r, 100))
    expect(calc.lockSetId.value).toBeNull()
    expect(vi.mocked(saveWicketData).mock.calls[vi.mocked(saveWicketData).mock.calls.length - 1]?.[0]).toMatchObject({
      lockSetId: null, providesLock: 'customer', lockInstaller: 'manufacturer',
    })
    expect(saveWicketAccessoryComposition).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('сохраняет выбранный customer-owned комплект отдельно от состава комплектующих', async () => {
    calc.applyAccessoryComposition({
      lockVersion: 1,
      lockComponents: [], skud: [], doorClosers: [], bumpers: [],
      orderTotals: { priceRetail: 0, priceDealer: 0 },
    })
    const lockPresence = mount(IsTherelock, {
      global: { plugins: [testRouter], stubs: ['B24Button'] },
    })
    await new Promise(r => setTimeout(r, 100))

    await lockPresence.find('input[name="lock-presence"][value="1"]').setValue()
    await lockPresence.find('input[name="providesLock"][value="customer"]').setValue()
    await lockPresence.get('textarea#customerLockNote').setValue('Согласовать модель замка')
    await lockPresence.vm.validateBeforeLeave()
    await new Promise(r => setTimeout(r, 100))

    expect(calc.isThereLock.value).toBe(1)
    expect(calc.providesLock.value).toBe('customer')
    expect(calc.lockInstaller.value).toBe('manufacturer')
    expect(saveWicketAccessoryComposition).not.toHaveBeenCalled()
    const rootPayload = vi.mocked(saveWicketData).mock.calls[vi.mocked(saveWicketData).mock.calls.length - 1]?.[0]
    expect(rootPayload).toMatchObject({
      lockSetId: null,
      providesLock: 'customer',
      lockInstaller: 'manufacturer',
    })
    lockPresence.unmount()

    const lockType = mount(LockType, {
      global: {
        plugins: [testRouter],
        stubs: ['B24Button', 'B24SelectMenu', 'ImageViewer'],
      },
    })
    await new Promise(r => setTimeout(r, 100))
    expect(lockType.find('input[name="wicket-lock-set"]:checked').exists()).toBe(false)
    expect(calc.lockSetId.value).toBeNull()
    await lockType.find('input[name="wicket-lock-set"][value="7"]').setValue(true)
    await lockType.findAll('button').find(button => button.text() === 'Далее')!.trigger('click')
    await new Promise(r => setTimeout(r, 100))

    expect(saveWicketAccessoryComposition).not.toHaveBeenCalled()
    expect(vi.mocked(saveWicketData).mock.calls[vi.mocked(saveWicketData).mock.calls.length - 1]?.[0]).toMatchObject({
      lockSetId: 7,
      providesLock: 'customer',
      lockInstaller: 'manufacturer',
    })
  })

  it('IsTherelock очищает существующий root-комплект без удаления standalone child rows', async () => {
    calc.lockSetId.value = 7
    calc.isThereLock.value = 1
    calc.isThereLockName.value = 'Есть'
    calc.providesLock.value = 'customer'
    calc.lockInstaller.value = 'customer'
    calc.setAccessorySelections('lock_component', [{
      role: 'lock_component',
      materialItemId: 701,
      providedByManufacturer: true,
      installedByManufacturer: false,
    }])

    const wrapper = mount(IsTherelock, {
      global: { plugins: [testRouter], stubs: ['B24Button'] },
    })
    await new Promise(r => setTimeout(r, 100))
    vi.mocked(saveWicketData).mockClear()
    vi.mocked(saveWicketAccessoryComposition).mockClear()

    await wrapper.find('input[name="lock-presence"][value="0"]').setValue()
    await wrapper.findAll('button').find(button => button.text() === 'Далее')!.trigger('click')
    await new Promise(r => setTimeout(r, 100))

    expect(vi.mocked(saveWicketData).mock.calls[vi.mocked(saveWicketData).mock.calls.length - 1]?.[0]).toMatchObject({
      lockSetId: null,
      providesLock: null,
      lockInstaller: null,
    })
    expect(saveWicketAccessoryComposition).not.toHaveBeenCalled()
    expect(calc.getAccessorySelections().lockComponents).toEqual([{
      role: 'lock_component',
      materialItemId: 701,
      providedByManufacturer: true,
      installedByManufacturer: false,
    }])
  })

  it('IsTherelock сохраняет локальный выбор и не пересчитывает после rejected root save', async () => {
    calc.lockSetId.value = 7
    calc.isThereLock.value = 1
    calc.isThereLockName.value = 'Есть'
    calc.providesLock.value = 'manufacturer'
    calc.lockInstaller.value = 'manufacturer'
    calc.priceRetail.value = 100
    const wrapper = mount(IsTherelock, {
      global: { plugins: [testRouter], stubs: ['B24Button'] },
    })
    await new Promise(r => setTimeout(r, 100))
    vi.mocked(saveWicketData).mockRejectedValueOnce(new Error('rejected'))
    vi.mocked(recalculate).mockClear()

    await wrapper.find('input[name="providesLock"][value="customer"]').setValue()
    await wrapper.get('textarea#customerLockNote').setValue('Согласовать модель замка')
    await wrapper.vm.validateBeforeLeave()
    await new Promise(r => setTimeout(r, 100))

    expect(calc.providesLock.value).toBe('manufacturer')
    expect(wrapper.find('input[name="providesLock"][value="customer"]:checked').exists()).toBe(true)
    expect(calc.data.value.find(block => block.blockName === 'Замок')?.params).toContainEqual({
      paramCode: 'lockProvider', name: 'Замок предоставляет',
      value: 'Предоставляет изготовитель',
    })
    expect(recalculate).not.toHaveBeenCalled()
  })

  it('LockType сохраняет выбранный комплект и очищает legacy-поля ручки', async () => {
    calc.modelId.value = '2'
    calc.lockSetId.value = null

    const wrapper = mount(LockType, {
      global: {
        plugins: [testRouter],
        stubs: ['B24Button', 'B24SelectMenu', 'ImageViewer'],
      },
    })

    await new Promise(r => setTimeout(r, 100))

    expect(saveWicketAccessoryComposition).not.toHaveBeenCalled()
    expect(saveWicketData).not.toHaveBeenCalled()
    await wrapper.find('input[name="wicket-lock-set"][value="7"]').setValue(true)
    await wrapper.findAll('button').find(button => button.text() === 'Далее')!.trigger('click')
    await new Promise(r => setTimeout(r, 100))

    expect(saveWicketAccessoryComposition).not.toHaveBeenCalled()
    expect(saveWicketData).toHaveBeenCalled()
    const saveCalls = vi.mocked(saveWicketData).mock.calls
    const payload = saveCalls[saveCalls.length - 1]?.[0]
    expect(payload).toMatchObject({
      orderId: 42,
      productRowId: 7,
      modelId: '2',
      lockSetId: 7,
      providesLock: 'manufacturer',
      lockInstaller: 'manufacturer',
      lockPenId: null,
      lockPenColorId: null,
    })
    for (const key of ['typeLock', 'lockComponentIds', 'lockComponentsInstalled']) {
      expect(payload).not.toHaveProperty(key)
    }
  })

  it('Pen при редактировании не перетирает сохранённую дополнительную ручку первой из списка', async () => {
    calc.modelId.value = '2'
    calc.isTherePenName.value = 'Будет'
    calc.isTherePen.value = 1
    calc.isTherePen.value = 1
    calc.additionalPenId.value = 9
    calc.penColorId.value = 6

    mount(Pen, {
      global: {
        plugins: [testRouter],
        stubs: ['B24Button', 'B24SelectMenu', 'ImageViewer'],
      },
    })

    await new Promise(r => setTimeout(r, 100))

    expect(saveWicketData).not.toHaveBeenCalled()
    expect(calc.additionalPenId.value).toBe(9)
    expect(calc.penColorId.value).toBe(6)
  })

  it('ShieldType сохраняет выбранный цвет при смене типа щита', async () => {
    calc.modelId.value = '2'
    calc.paintId.value = 7
    calc.colorShieldName.value = 'Сохранённый цвет'

    vi.mocked(getColorShield).mockResolvedValueOnce({
      colorShield: [
        { id: 1, name: 'Первый цвет', paintCategoryId: 30, paintCategoryName: 'Palette', isFixedColor: true, requiresColorNote: false, isCustomerSupplied: false, colors: [{id:91,name:'Первый цвет',hex:'#111111',image:null}], primers: [], paintTypeId: 1, paintTypeName: 'Порошок', consumptionRate: 1 },
        { id: 7, name: 'Сохранённый цвет', paintCategoryId: 30, paintCategoryName: 'Palette', isFixedColor: true, requiresColorNote: false, isCustomerSupplied: false, colors: [{id:97,name:'Сохранённый цвет',hex:'#777777',image:null}], primers: [], paintTypeId: 1, paintTypeName: 'Порошок', consumptionRate: 1 },
      ],
    })

    let finishNets!: (value: { items: [] }) => void
    vi.mocked(getNets).mockImplementationOnce(() => new Promise(resolve => {
      finishNets = resolve
    }))

    const wrapper = mount(ShieldType, {
      global: {
        plugins: [testRouter],
        stubs: {
          B24Button: true,
          B24Modal: true,
          B24RadioGroup: true,
          B24SelectMenu: {
            props: ['modelValue'],
            template: '<div data-testid="select" :data-value="String(modelValue ?? \'\')" />',
          },
        },
      },
    })

    await new Promise(r => setTimeout(r, 0))

    expect(wrapper.text()).not.toContain('Цвет рамы')

    finishNets({ items: [] })
    await new Promise(r => setTimeout(r, 0))
    vi.mocked(saveWicketData).mockClear()

    await wrapper.find('input[value="lowerNet"]').setValue(true)
    await new Promise(r => setTimeout(r, 0))

    expect(saveWicketData).not.toHaveBeenCalled()
    await wrapper.get('input[name="provider-lower"][value=""]').setValue(true)
    await wrapper.get('#heightLowerPartCustom').setValue('150')
    expect(await wrapper.vm.validateBeforeLeave()).toBe(true)
    const saveCalls = vi.mocked(saveWicketData).mock.calls
    expect(saveCalls[saveCalls.length - 1]?.[0]).toMatchObject({
      shieldType: 'lowerNet',
    })
    expect(calc.paintId.value).toBe(7)
    expect(calc.colorShieldName.value).toBe('Сохранённый цвет')
    expect(saveCalls[saveCalls.length - 1]?.[0]).not.toHaveProperty('colorShieldId')

    wrapper.unmount()
  })
})
