import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'

import type { WicketAccessoryCompositionResponse } from '../../app/api/wicket.types'
import { useWicketFormStore } from './wicketFormStore'
import { useWicketWizardStore } from './wicketWizardStore'

function composition(): WicketAccessoryCompositionResponse {
  const row = (materialItemId: number, relationRole: string) => ({
    id: materialItemId * 10,
    orderId: 42,
    statusId: 1,
    statusCode: 'draft',
    statusName: 'Черновик',
    lockVersion: 1,
    sortOrder: 1,
    isActive: true,
    quantity: '1',
    priceMode: 'auto',
    baseRetailUnitPrice: null,
    baseDealerUnitPrice: null,
    adjustmentType: 'none',
    adjustmentValue: null,
    retailUnitPrice: null,
    dealerUnitPrice: null,
    retailTotalPrice: null,
    dealerTotalPrice: null,
    allowedActions: [],
    productType: relationRole.endsWith('_installation') ? 'service' : 'material',
    rowKind: relationRole.endsWith('_installation') ? 'service' : 'material',
    modelId: null,
    parentProductRowId: 7,
    materialItemId,
    relationRole,
    name: `Item ${materialItemId}`,
    article: `A-${materialItemId}`,
    unit: { code: 'pcs', name: 'штука', symbol: 'шт' },
  })

  return {
    lockVersion: 8,
    lockComponents: [row(11, 'lock_component'), row(11, 'lock_component_installation'), row(12, 'lock_component')],
    skud: [row(21, 'skud'), row(22, 'skud_installation')],
    doorClosers: [row(31, 'door_closer')],
    bumpers: [],
    orderTotals: { priceRetail: null, priceDealer: null },
  } as unknown as WicketAccessoryCompositionResponse
}

describe('wicketFormStore accessory composition', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('does not complete painting from a selected color when its explicit performer code is invalid', () => {
    const store = useWicketFormStore()
    store.loadFromApi({ modelId: '1', widthProyema: 1000, heightProyema: 2000,
      openingOptionId: 17, colorShieldId: 9, doesPaintingFrameCode: 'unknown', visitedPages: [] })
    expect(useWicketWizardStore().activePage).toBe('page_painting')
  })

  it('uses codes for fresh roles and presentation labels for restored independent summary', () => {
    const store = useWicketFormStore()
    expect(store.providesMaterial).toBe('manufacturer')
    store.loadFromApi({ fillingSideCount: 0, providesPaintCode: 'customer', providesPaint: 'Иная подпись',
      providesPrimerCode: 'manufacturer', doesPaintingFrameCode: 'customer' })
    expect(store.providesPaint).toBe('customer')
    expect(store.providesPrimer).toBe('manufacturer')
    expect(store.data.find(block => block.blockName === 'Окраска')?.params).toContainEqual({ paramCode: 'paintProvider', name: 'Поставщик краски', value: 'Предоставляет заказчик' })
    expect(store.data.find(block => block.blockName === 'Окраска')?.params).toContainEqual({ paramCode: 'paintingPerformer', name: 'Окраска каркаса', value: 'Выполняет заказчик' })
    store.resetFormFields()
    expect(store.providesPaint).toBe('manufacturer')
  })

  it.each(Array.from({ length: 11 }, (_, index) => String(index + 1)))('type %s migrates legacy manufacturing progress and relocates restored summary fields', modelId => {
    const store = useWicketFormStore()
    const wizard = useWicketWizardStore()
    store.loadFromApi({
      modelId, activePage: 'page1', reachedStep: 'page1', visitedPages: ['page1'],
      providesMaterial: 'Предоставляет заказчик', providesPaint: 'Предоставляет заказчик',
      doesPaintingFrame: 'Выполняет заказчик', doesAssembly: 'Выполняет заказчик',
    })
    expect(wizard.activePage).toBe('page7')
    expect(wizard.visitedPages).toEqual(['page7'])
    expect(wizard.isPageAccessible('page1')).toBe(false)
    expect(wizard.isPageAccessible('page2')).toBe(false)
    expect(store.data.some(block => block.blockName === 'Вариант изготовления')).toBe(false)
    expect(store.data.find(block => block.blockName === 'Заполнение')?.params[0]).toEqual({
      paramCode: 'fillingProvider', name: 'Материал заполнения', value: 'Предоставляет заказчик',
    })
    expect(store.data.find(block => block.blockName === 'Окраска')?.params.slice(0, 2)).toEqual([
      { paramCode: 'paintProvider', name: 'Поставщик краски', value: 'Предоставляет заказчик' },
      { paramCode: 'paintingPerformer', name: 'Окраска каркаса', value: 'Выполняет изготовитель' },
    ])
    expect(store.doesAssembly).toBe('customer')
  })

  it('uses legacy reachedStep when activePage was omitted', () => {
    const store = useWicketFormStore()
    store.loadFromApi({ modelId: '1', reachedStep: 'page1', visitedPages: [] })
    expect(useWicketWizardStore().activePage).toBe('page7')
    expect(useWicketWizardStore().visitedPages).toEqual(['page7'])
  })

  it('empty canonical composition leaves root lock-set state unchanged', () => {
    const store = useWicketFormStore()
    store.lockSetId = 7
    store.providesLock = 'customer'
    store.lockInstaller = 'customer'
    const empty = composition()
    empty.lockComponents = []
    empty.skud = []
    empty.doorClosers = []
    empty.bumpers = []

    store.applyAccessoryComposition(empty)

    expect(store.lockSetId).toBe(7)
    expect(store.providesLock).toBe('customer')
    expect(store.lockInstaller).toBe('customer')
    expect(store.addons.doorCloser).toMatchObject({
      isThere: 0,
      provided: 'manufacturer',
      installed: 'manufacturer',
    })
    expect(store.addons.bumper).toMatchObject({
      isThere: 0,
      provided: 'manufacturer',
      installed: 'manufacturer',
    })
  })

  it('restores grouped selections and installation choices from canonical child rows', () => {
    const store = useWicketFormStore()

    store.applyAccessoryComposition(composition())

    expect(store.accessoryCompositionLockVersion).toBe(8)
    expect(store.lockComponentIds).toEqual([11, 12])
    expect(store.lockComponentsInstalled).toBe('manufacturer')
    expect(store.addons.skud).toMatchObject({
      isThere: 1,
      itemId: 21,
      itemIds: [21, 22],
      provided: 'manufacturer',
      installed: 'manufacturer',
    })
    expect(store.addons.doorCloser).toMatchObject({
      isThere: 1,
      itemId: 31,
      itemIds: [31],
      provided: 'manufacturer',
      installed: 'customer',
    })
    expect(store.addons.bumper.isThere).toBe(0)
  })

  it('builds complete canonical desired state without prices', () => {
    const store = useWicketFormStore()
    store.applyAccessoryComposition(composition())

    expect(store.getAccessorySelections()).toEqual({
      lockComponents: [
        { role: 'lock_component', materialItemId: 11, providedByManufacturer: true, installedByManufacturer: true },
        { role: 'lock_component', materialItemId: 12, providedByManufacturer: true, installedByManufacturer: false },
      ],
      skud: [
        { role: 'skud', materialItemId: 21, providedByManufacturer: true, installedByManufacturer: false },
        { role: 'skud', materialItemId: 22, providedByManufacturer: false, installedByManufacturer: true },
      ],
      doorClosers: [
        { role: 'door_closer', materialItemId: 31, providedByManufacturer: true, installedByManufacturer: false },
      ],
      bumpers: [],
    })
  })

  it('round-trips mixed plural ownership and installation associations unchanged', () => {
    const store = useWicketFormStore()
    store.applyAccessoryComposition(composition())

    expect(store.getAccessorySelections()).toEqual({
      lockComponents: [
        { role: 'lock_component', materialItemId: 11, providedByManufacturer: true, installedByManufacturer: true },
        { role: 'lock_component', materialItemId: 12, providedByManufacturer: true, installedByManufacturer: false },
      ],
      skud: [
        { role: 'skud', materialItemId: 21, providedByManufacturer: true, installedByManufacturer: false },
        { role: 'skud', materialItemId: 22, providedByManufacturer: false, installedByManufacturer: true },
      ],
      doorClosers: [
        { role: 'door_closer', materialItemId: 31, providedByManufacturer: true, installedByManufacturer: false },
      ],
      bumpers: [],
    })
  })

  it('round-trips standalone lock, closer, and bumper branches without changing root lock set', () => {
    const store = useWicketFormStore()
    store.lockSetId = 7
    store.providesLock = 'manufacturer'
    store.lockInstaller = 'customer'
    const source = composition()
    source.lockComponents = [source.lockComponents[1]]
    source.doorClosers = [{ ...source.doorClosers[0], productType: 'service', rowKind: 'service', relationRole: 'door_closer_installation' }]
    source.bumpers = [{ ...source.doorClosers[0], materialItemId: 41, productType: 'service', rowKind: 'service', relationRole: 'bumper_installation' }]

    store.applyAccessoryComposition(source)

    expect(store.lockSetId).toBe(7)
    expect(store.providesLock).toBe('manufacturer')
    expect(store.lockInstaller).toBe('customer')
    expect(store.addons.doorCloser).toMatchObject({
      itemId: 31,
      provided: 'customer',
      installed: 'manufacturer',
    })
    expect(store.addons.bumper).toMatchObject({
      itemId: 41,
      provided: 'customer',
      installed: 'manufacturer',
    })
    expect(store.getAccessorySelections()).toMatchObject({
      lockComponents: [{ role: 'lock_component', materialItemId: 11, providedByManufacturer: false, installedByManufacturer: true }],
      doorClosers: [{ role: 'door_closer', materialItemId: 31, providedByManufacturer: false, installedByManufacturer: true }],
      bumpers: [{ role: 'bumper', materialItemId: 41, providedByManufacturer: false, installedByManufacturer: true }],
    })
  })

  it('keeps legacy accessory selections while rebuilding a summary without standalone accessory blocks', () => {
    const store = useWicketFormStore()
    const source = composition()
    source.bumpers = [{
      ...source.doorClosers[0],
      materialItemId: 41,
      productType: 'material',
      rowKind: 'material',
      relationRole: 'bumper',
    }]

    store.applyAccessoryComposition(source)
    store.loadFromApi({ modelId: '1' })

    expect(store.getAccessorySelections()).toEqual({
      lockComponents: [
        { role: 'lock_component', materialItemId: 11, providedByManufacturer: true, installedByManufacturer: true },
        { role: 'lock_component', materialItemId: 12, providedByManufacturer: true, installedByManufacturer: false },
      ],
      skud: [
        { role: 'skud', materialItemId: 21, providedByManufacturer: true, installedByManufacturer: false },
        { role: 'skud', materialItemId: 22, providedByManufacturer: false, installedByManufacturer: true },
      ],
      doorClosers: [
        { role: 'door_closer', materialItemId: 31, providedByManufacturer: true, installedByManufacturer: false },
      ],
      bumpers: [
        { role: 'bumper', materialItemId: 41, providedByManufacturer: true, installedByManufacturer: false },
      ],
    })
    const standaloneBlockNames = [
      'Комплектующие замка',
      'Доводчик',
      'Отбойник',
      'СКУД',
    ]
    for (const blockName of standaloneBlockNames) {
      expect(store.data.map(block => block.blockName)).not.toContain(blockName)
    }
  })

  it('удаляет самостоятельные шаги и заменяет шаг клиента расчётом при восстановлении', () => {
    const store = useWicketFormStore()
    const wizard = useWicketWizardStore()

    store.loadFromApi({
      modelId: '1',
      activePage: 'page11',
      visitedPages: [
        'page1',
        'page7',
        'page_lock_type',
        'page_lock_components',
        'page10',
        'page_door_closer',
        'page_bumper',
        'page_skud',
        'page11',
      ],
    })

    expect(wizard.activePage).toBe('page12')
    expect(wizard.visitedPages).toEqual([
      'page7',
      'page5',
      'page3',
      'page2',
      'page_painting',
      'page_priming',
      'page9',
      'page10',
      'page_cover_strip',
      'page_additional_materials',
      'page12',
      'page_lock_type',
    ])
  })

  it('falls back from a retired legacy active page without changing valid active-page restoration', () => {
    const store = useWicketFormStore()
    const wizard = useWicketWizardStore()
    const retiredPages = [
      'page_lock_components',
      'page_door_closer',
      'page_bumper',
      'page_skud',
    ]

    store.loadFromApi({
      modelId: '1',
      activePage: 'page_door_closer',
      visitedPages: ['page1', 'page7', 'page_lock_components', 'page10', 'page_door_closer'],
    })

    expect(wizard.activePage).toBe('page7')
    expect(wizard.visitedPages).toEqual(['page7', 'page10'])
    for (const page of retiredPages) {
      expect(wizard.visitedPages).not.toContain(page)
    }

    store.loadFromApi({
      modelId: '1',
      activePage: 'page10',
      visitedPages: ['page1', 'page7', 'page10'],
    })

    expect(wizard.activePage).toBe('page10')
  })

  it.each(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11'])(
    'тип %s: заменяет сохранённый page11 расчётом даже без списка посещённых шагов',
    modelId => {
      const store = useWicketFormStore()
      const wizard = useWicketWizardStore()

      store.loadFromApi({ modelId, activePage: 'page11', visitedPages: [] })

      expect(wizard.activePage).toBe('page12')
      expect(wizard.visitedPages).toContain('page12')
      expect(wizard.isPageAccessible('page11')).toBe(false)
    },
  )

  it.each(['1', '2'])('тип %s: восстановление полного расчёта не создаёт шаг клиента', modelId => {
    const store = useWicketFormStore()
    const wizard = useWicketWizardStore()

    store.loadFromApi({
      modelId,
      widthProyema: '1000',
      heightProyema: '2000',
      fillSide: 'Одна сторона',
      idFacade: 5,
      shieldType: 'Тип_1',
      openingOptionId: 1,
      raspolozheniyePolotna: 'Вертикально',
      paintId: 1, paintColorId: 91, paintSelection: { isFixedColor: true, requiresColorNote: false, isPaintAvailable: true },
      isTherePen: 0,
      priceRetail: '1000',
    })

    expect(wizard.visitedPages).toContain('page12')
    expect(wizard.isPageAccessible('page11')).toBe(false)
  })

  it.each(Array.from({ length: 11 }, (_, index) => String(index + 1)))('type %s completes customer painting without a color', modelId => {
    const store = useWicketFormStore()
    const wizard = useWicketWizardStore()
    const payload = {
      modelId, widthProyema: '1000', heightProyema: '2000', fillingSideCount: 0,
      idFacade: 5, shieldType: 'Тип_1', openingOptionId: 1,
      raspolozheniyePolotna: 'Вертикально', doesPaintingFrame: 'Выполняет заказчик',
    }
    store.loadFromApi(payload)
    expect(wizard.visitedPages).toContain('page_painting')
    store.loadFromApi({ ...payload, doesPaintingFrame: 'Выполняет изготовитель' })
    expect(wizard.visitedPages).not.toContain('page_painting')
  })
})

describe('wicketFormStore restored shield summary', () => {
  beforeEach(() => setActivePinia(createPinia()))

  describe.each(['1', '11'])('model %s', modelId => {
    it.each([
      ['Тип_1', 'Без сеток', []],
      ['Тип_2', 'Сетка снизу', [{ paramCode: 'lowerHeight', name: 'Высота нижней части', value: '200' }]],
      ['Тип_3', 'Сетка снизу и сверху', [
        { paramCode: 'upperHeight', name: 'Высота верхней части', value: '300' },
        { paramCode: 'lowerHeight', name: 'Высота нижней части', value: '200' },
      ]],
      ['Тип_4', 'Сетка сбоку', [
        { paramCode: 'sideWidth', name: 'Ширина боковой части', value: '100' },
        { paramCode: 'grilleSide', name: 'Расположение решётки', value: 'Возле замка' },
      ]],
      ['Тип_5', 'Сетка сверху', [{ paramCode: 'upperHeight', name: 'Высота верхней части', value: '300' }]],
    ] as const)('restores %s zone summary without mounting the form', (shieldType, label, zones) => {
      const store = useWicketFormStore()
      store.loadFromApi({
        modelId,
        shieldType,
        heightTopPart: '300',
        heightLowerPart: '200',
        widthSidePart: '100',
        grilleLocation: 'Возле замка',
        assortmentHeightUpperNetId: 31,
        netWidthProviderTop: 'executor',
        priceRetail: '1000',
        activePage: 'page12',
      })

      const shieldSummary = store.data.find(block => block.blockName === 'Тип щита')
      expect(shieldSummary?.params).toEqual([
        { paramCode: 'frameSubtype', name: 'Тип щита', value: label },
        ...zones,
      ])
    })
  })
})

describe('canonical painting selection', () => {
  beforeEach(() => setActivePinia(createPinia()))
  it('loads numeric canonical IDs, gives canonical precedence and clears missing order state', () => {
    const store = useWicketFormStore()
    store.loadFromApi({ paintId: '7', paintColorId: '92', colorShieldId: 999, paintSelectionUnavailable: true, paintSelection: { isFixedColor: true, requiresColorNote: false, isPaintAvailable: true } })
    expect(store.paintId).toBe(7)
    expect(store.colorShieldId).toBe(7)
    expect(store.paintColorId).toBe(92)
    expect(store.paintSelectionUnavailable).toBe(true)
    store.loadFromApi({ colorShieldId: '8' })
    expect(store.paintId).toBe(8)
    expect(store.paintColorId).toBeNull()
    expect(store.paintSelectionUnavailable).toBe(false)
    store.loadFromApi({ paintId: null, paintColorId: null, colorShieldId: 9 })
    expect(store.paintId).toBeNull()
    store.resetFormFields()
    expect(store.paintColorId).toBeNull()
    expect(store.paintSelection).toBeNull()
  })
  it('never retains malformed paint IDs as strings', () => {
    const store = useWicketFormStore()
    store.loadFromApi({ paintId: 'invalid', paintColorId: -3 })
    expect(store.paintId).toBeNull()
    expect(store.paintColorId).toBeNull()
  })
  it('updates summaries by stable code even after renaming', () => {
    const store = useWicketFormStore()
    store.data = [{ blockCode: 'painting', blockName: 'Renamed', params: [] }, { blockName: 'Окраска', params: [] }]
    store.setCodedBlock('painting', 'New title', [{ paramCode: 'color', name: 'New label', value: 'Blue' }])
    expect(store.data).toHaveLength(2)
    expect(store.data[0]?.params[0]?.paramCode).toBe('color')
  })
})

 describe('customer lock set loading', () => {
  it('restores presence without a catalog ID using the stable provider code', () => {
    setActivePinia(createPinia())
    const store = useWicketFormStore()
    store.loadFromApi({ lockSetId: null, providesLockCode: 'customer', lockInstallerCode: 'manufacturer' })
    expect(store.isThereLock).toBe(1)
    expect(store.providesLock).toBe('customer')
  })
})

 describe('two pen root fields', () => {
  it('loads canonical numeric FKs and resets them', () => {
    setActivePinia(createPinia())
    const store = useWicketFormStore()
    store.loadFromApi({ additionalPenSidesConfigured: '1', additionalPenStreetId: '7', additionalPenStreetColorId: '3', additionalPenYardId: '8', additionalPenYardColorId: null })
    expect(store.additionalPenStreetId).toBe(7)
    expect(store.additionalPenYardId).toBe(8)
    expect(store.additionalPenSidesConfigured).toBe(1)
    store.resetFormFields()
    expect(store.additionalPenStreetId).toBe(null)
    expect(store.additionalPenSidesConfigured).toBe(0)
  })
})

 describe('two pen summaries', () => {
  it('reopens the historical orientation page as the filling step and preserves its selection', () => {
    const store = useWicketFormStore()
    const wizard = useWicketWizardStore()
    store.loadFromApi({
      modelId: '2', fillSide: 1, fillingOrientationCode: 'horizontal',
      activePage: 'page6', visitedPages: ['page7', 'page5', 'page3', 'page6'],
    })
    expect(wizard.activePage).toBe('page2')
    expect(wizard.visitedPages).not.toContain('page6')
    expect(store.raspolozheniyePolotna).toBe('horizontal')
  })

  it('restores a customer-supplied filling at the provider step instead of the saved catalog page', () => {
    const store = useWicketFormStore()
    const wizard = useWicketWizardStore()
    store.loadFromApi({
      modelId: '4', fillSide: 1, providesMaterialCode: 'customer',
      activePage: 'page2_facade_lamel', visitedPages: ['page7', 'page2', 'page2_facade_lamel'],
      customerSidingNote: 'Ламели заказчика',
    })
    expect(wizard.activePage).toBe('page2')
    expect(wizard.visitedPages).not.toContain('page2_facade_lamel')
    expect(store.customerFillingNote).toBe('Ламели заказчика')
  })

  it('restores per-side modes and notes without displaying a shared supplier', () => {
    setActivePinia(createPinia())
    const store = useWicketFormStore()
    store.loadFromApi({
      additionalPenSidesConfigured: 1, isTherePen: 1,
      additionalPenStreetMode: 'custom', additionalPenStreetNote: 'По эскизу заказчика',
      additionalPenYardMode: 'customer', additionalPenYardNote: 'Привезут к монтажу',
      penProvidedCode: 'manufacturer', penInstalledCode: 'manufacturer',
    })
    expect(store.additionalPenStreetMode).toBe('custom')
    expect(store.additionalPenYardMode).toBe('customer')
    expect(store.additionalPenStreetNote).toBe('По эскизу заказчика')
    expect(store.additionalPenYardNote).toBe('Привезут к монтажу')
    const params = store.data.find(block => block.blockCode === 'additionalPen')!.params
    expect(params.map(({ paramCode, value }) => ({ paramCode, value }))).toEqual([
      { paramCode: 'presence', value: 'Будет' },
      { paramCode: 'streetPenMode', value: 'Ручка изготовителя нестандартная' },
      { paramCode: 'streetPenNote', value: 'По эскизу заказчика' },
      { paramCode: 'yardPenMode', value: 'Ручка заказчика' },
      { paramCode: 'yardPenNote', value: 'Привезут к монтажу' },
    ])
    store.loadFromApi({ additionalPenSidesConfigured: 1, additionalPenYardMode: 'standard', additionalPenYardNote: 'Устаревший текст' })
    expect(store.additionalPenStreetMode).toBeNull()
    expect(store.additionalPenStreetNote).toBe('')
    expect(store.additionalPenYardNote).toBe('')
    store.resetFormFields()
    expect(store.additionalPenYardMode).toBeNull()
  })
  it.each([0, 1])('restores stable side codes with presence %s', isTherePen => {
    setActivePinia(createPinia())
    const store = useWicketFormStore()
    store.loadFromApi({ additionalPenSidesConfigured: 1, isTherePen, additionalPenStreetId: isTherePen ? 7 : null, additionalPenStreetMarking: 'Renamed', additionalPenStreetColorName: 'Renamed color', additionalPenYardId: null, penProvidedCode: 'customer', penInstalledCode: 'manufacturer' })
    const params = store.data.find(block => block.blockCode === 'additionalPen')?.params
    expect(params).toContainEqual({ paramCode: 'streetPenModel', name: 'Ручка с улицы', value: isTherePen ? 'Renamed' : 'Не требуется' })
    expect(params).toContainEqual({ paramCode: 'yardPenModel', name: 'Ручка со двора', value: 'Не требуется' })
  })
})

it('restores the retired yard laying step to yard material selection', () => {
  setActivePinia(createPinia())
  const store = useWicketFormStore()
  const wizard = useWicketWizardStore()
  store.loadFromApi({ modelId: '3', fillSide: 2, reachedStep: 'page2_yard_fence_laying', visitedPages: ['page7', 'page2_yard_fence_laying'] })
  expect(wizard.activePage).toBe('page2_yard_fence')
  expect(wizard.visitedPages).toContain('page2_yard_fence')
  expect(wizard.visitedPages).not.toContain('page2_yard_fence_laying')
})

it('reconstructs legacy type2 progress with shield before orientation and filling', () => {
  setActivePinia(createPinia())
  useWicketFormStore().loadFromApi({ modelId: '2', widthProyema: 1000, heightProyema: 2000,
    openingOptionId: 1, frameSubtypeCode: 'noNet', fillingOrientationCode: 'vertical',
    fillingSideCount: 1, idFacade: 10 })
  const pages = useWicketWizardStore().visitedPages
  expect(pages.slice(0, 4)).toEqual(['page7', 'page5', 'page3', 'page2'])
  expect(pages).toContain('page2_facade_profnastil')
})
