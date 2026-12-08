import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useCalculation } from './useCalculation'
import { useWicketFormStore } from '../stores/wicket/wicketFormStore'
import type { WicketAccessoryCompositionResponse } from '../app/api/wicket.types'

const apiMocks = vi.hoisted(() => ({ saveWicketAccessoryComposition: vi.fn() }))
vi.mock('../app/api/wicket', async importOriginal => ({
  ...await importOriginal<typeof import('../app/api/wicket')>(),
  saveWicketAccessoryComposition: apiMocks.saveWicketAccessoryComposition,
}))

describe('useCalculation', () => {
  let calc: ReturnType<typeof useCalculation>

  beforeEach(() => {
    setActivePinia(createPinia())
    calc = useCalculation()
    calc.reset()
    calc.orderId.value = 42
    calc.productRowId.value = 7
    calc.modelId.value = '1'
    apiMocks.saveWicketAccessoryComposition.mockReset()
  })

  it('loads and saves canonical primary-handle IDs without reinterpreting the legacy ID namespace', () => {
    calc.loadFromApi({ lockPenId: 7, lockPenMaterialItemId: '100007', lockPenColorId: 91 })
    expect(calc.lockPenMaterialItemId.value).toBe(100007)
    expect(calc.getFullSavePayload()).toMatchObject({ lockPenMaterialItemId: 100007, lockPenColorId: 91 })
    expect(calc.getFullSavePayload()).not.toHaveProperty('lockPenId')
    calc.reset()
    expect(calc.lockPenMaterialItemId.value).toBeNull()
  })

  it('submits the selected modes and notes only for the modes that support notes', () => {
    calc.loadFromApi({
      additionalPenSidesConfigured: 1,
      additionalPenStreetMode: 'standard', additionalPenStreetMaterialItemId: 7, additionalPenStreetColorId: 91,
      additionalPenYardMode: 'customer', additionalPenYardNote: '  Привезут к монтажу  ',
    })
    calc.additionalPenStreetNote.value = 'Примечание от предыдущего варианта'
    expect(calc.getFullSavePayload()).toMatchObject({
      additionalPenStreetMode: 'standard', additionalPenStreetMaterialItemId: 7, additionalPenStreetColorId: 91,
      additionalPenStreetNote: null, additionalPenYardMode: 'customer', additionalPenYardNote: 'Привезут к монтажу',
    })
    calc.additionalPenYardNote.value = ' '
    expect(calc.getFullSavePayload().additionalPenYardNote).toBeNull()
  })

  it('keeps preview separate from saved color and clears it when resetting or loading another selection', () => {
    calc.colorShieldHex.value = '#315c2b'
    calc.colorShieldPreviewHex.value = ''
    expect(calc.colorShieldHex.value).toBe('')
    expect(useWicketFormStore().colorShieldHex).toBe('#315c2b')
    expect(calc.getFullSavePayload()).not.toHaveProperty('colorShieldPreviewHex')
    calc.loadFromApi({ paintId: 3, paintColorId: 93 })
    expect(calc.colorShieldPreviewHex.value).toBeNull()
    calc.colorShieldPreviewHex.value = ''
    calc.reset()
    expect(calc.colorShieldPreviewHex.value).toBeNull()
  })

  describe('loadFromApi — данные не теряются при загрузке', () => {
    it('preserves explicit universal handle references in the full save payload', () => {
    const calc = useCalculation()
    calc.loadFromApi({ additionalPenMaterialItemId: 101, additionalPenStreetMaterialItemId: 107, additionalPenYardMaterialItemId: 108 })
    expect(calc.getFullSavePayload()).toEqual(expect.objectContaining({ additionalPenMaterialItemId: 101, additionalPenStreetMaterialItemId: 107, additionalPenYardMaterialItemId: 108 }))
    calc.reset()
    expect(calc.additionalPenMaterialItemId.value).toBeNull()
    expect(calc.additionalPenStreetMaterialItemId.value).toBeNull()
    expect(calc.additionalPenYardMaterialItemId.value).toBeNull()
  })
  it('восстанавливает ссылки формы профнастила Type 2', () => {
      const calc = useCalculation()

      calc.loadFromApi({
        modelId: '2',
        manufacturerFacadeId: 3,
        manufacturerYardId: 4,
        colorFacadeId: 7,
        colorYardId: 8,
      })

      expect(calc.manufacturerFacadeId.value).toBe(3)
      expect(calc.manufacturerYardId.value).toBe(4)
      expect(calc.colorFacadeId.value).toBe(7)
      expect(calc.colorYardId.value).toBe(8)
    })

    it('восстанавливает отсутствующие ID внешнего вида как null', () => {
      calc.loadFromApi({
        manufacturerFacadeId: null,
        manufacturerYardId: null,
        colorFacadeId: null,
        colorYardId: null,
      })

      expect(calc.manufacturerFacadeId.value).toBeNull()
      expect(calc.manufacturerYardId.value).toBeNull()
      expect(calc.colorFacadeId.value).toBeNull()
      expect(calc.colorYardId.value).toBeNull()
    })

    it('сохраняет разные ID внешнего вида фасада и двора в базовом payload', () => {
      calc.manufacturerFacadeId.value = 3
      calc.colorFacadeId.value = 7
      calc.manufacturerYardId.value = 4
      calc.colorYardId.value = 8

      expect(calc.getBaseSavePayload()).toMatchObject({
        manufacturerFacadeId: 3,
        colorFacadeId: 7,
        manufacturerYardId: 4,
        colorYardId: 8,
      })
    })

    it('сброс фасада очищает всю его выборку и не меняет двор', () => {
      calc.idFacade.value = 10
      calc.manufacturerFacadeId.value = 3
      calc.colorFacadeId.value = 7
      calc.materialSupplierFacade.value = 'Фасадный производитель'
      calc.materialFacade.value = 'Бревно'
      calc.formFacade.value = 'Гладкая'
      calc.typeOfCoatingFacade.value = 'Глянец'
      calc.colorFacade.value = 'RAL 8017'
      calc.colorFacadeHex.value = '#442F29'
      calc.colorFacadeImage.value = '/facade.jpg'
      calc.idYard.value = 20
      calc.manufacturerYardId.value = 4
      calc.colorYardId.value = 8
      calc.materialSupplierYard.value = 'Дворовый производитель'
      calc.colorYard.value = 'RAL 9003'
      calc.colorYardHex.value = '#F4F4F4'
      calc.colorYardImage.value = '/yard.jpg'

      calc.resetFacadeFilling()

      expect(calc.idFacade.value).toBe('')
      expect(calc.manufacturerFacadeId.value).toBeNull()
      expect(calc.colorFacadeId.value).toBeNull()
      expect(calc.materialSupplierFacade.value).toBe('')
      expect(calc.materialFacade.value).toBe('')
      expect(calc.formFacade.value).toBe('')
      expect(calc.typeOfCoatingFacade.value).toBe('')
      expect(calc.colorFacade.value).toBe('')
      expect(calc.colorFacadeHex.value).toBe('')
      expect(calc.colorFacadeImage.value).toBe('')
      expect(calc.idYard.value).toBe(20)
      expect(calc.manufacturerYardId.value).toBe(4)
      expect(calc.colorYardId.value).toBe(8)
      expect(calc.materialSupplierYard.value).toBe('Дворовый производитель')
      expect(calc.colorYard.value).toBe('RAL 9003')
      expect(calc.colorYardHex.value).toBe('#F4F4F4')
      expect(calc.colorYardImage.value).toBe('/yard.jpg')
    })

    it('сброс двора очищает всю его выборку и не меняет фасад', () => {
      calc.idFacade.value = 10
      calc.manufacturerFacadeId.value = 3
      calc.colorFacadeId.value = 7
      calc.materialSupplierFacade.value = 'Фасадный производитель'
      calc.colorFacade.value = 'RAL 8017'
      calc.colorFacadeHex.value = '#442F29'
      calc.colorFacadeImage.value = '/facade.jpg'
      calc.idYard.value = 20
      calc.manufacturerYardId.value = 4
      calc.colorYardId.value = 8
      calc.materialSupplierYard.value = 'Дворовый производитель'
      calc.materialYard.value = 'Корабельная доска'
      calc.formYard.value = 'Гладкая'
      calc.typeOfCoatingYard.value = 'Матовый'
      calc.colorYard.value = 'RAL 9003'
      calc.colorYardHex.value = '#F4F4F4'
      calc.colorYardImage.value = '/yard.jpg'

      calc.resetYardFilling()

      expect(calc.idYard.value).toBe('')
      expect(calc.manufacturerYardId.value).toBeNull()
      expect(calc.colorYardId.value).toBeNull()
      expect(calc.materialSupplierYard.value).toBe('')
      expect(calc.materialYard.value).toBe('')
      expect(calc.formYard.value).toBe('')
      expect(calc.typeOfCoatingYard.value).toBe('')
      expect(calc.colorYard.value).toBe('')
      expect(calc.colorYardHex.value).toBe('')
      expect(calc.colorYardImage.value).toBe('')
      expect(calc.idFacade.value).toBe(10)
      expect(calc.manufacturerFacadeId.value).toBe(3)
      expect(calc.colorFacadeId.value).toBe(7)
      expect(calc.materialSupplierFacade.value).toBe('Фасадный производитель')
      expect(calc.colorFacade.value).toBe('RAL 8017')
      expect(calc.colorFacadeHex.value).toBe('#442F29')
      expect(calc.colorFacadeImage.value).toBe('/facade.jpg')
    })

    const fullApiData: Record<string, unknown> = {
      orderId: 42,
      productRowId: 7,
      modelId: '1',
      productType: 'wicket',
      model: 'Калитка Тип 1',
      providesMaterial: 'Предоставляет изготовитель',
      providesPaint: 'Предоставляет изготовитель',
      doesPaintingFrame: 'Выполняет изготовитель',
      doesAssembly: 'Выполняет изготовитель',
      fillSide: 'Две стороны',
      materialFacadeGlob: 'Профлист',
      materialYardGlob: 'Сайдинг',
      nalichieStolbovName: 'Со столбами',
      hasStolby: 1,
      stolbId: 7,
      stolbName: '60/60/2',
      openingOptionId: 2,
      openingOptionName: 'Внутрь / Левая',
      peremichkaPolozheniyeId: '2',
      peremichkaPolozheniyeName: 'Перемычка над створкой',
      assortmentJumperId: 11,
      peremichkaSortamentName: '40/40/2',
      isTherePen: 1,
      isTherePenName: 'Будет',
      penProvided: 'Предоставляет заказчик',
      penInstalled: 'Устанавливает заказчик',
      penColor: 'Белая',
      typeLock: 'Тип_2',
      isThereLock: 0,
      isThereLockName: 'Нет',
      providesLock: 'Предоставляет изготовитель',
      lockInstaller: 'Выполняет изготовитель',
      widthProyema: '1100',
      heightProyema: '2100',
      clearanceProyema: '30',
      sostoyaniyeProyema: 'Готов',
      raspolozheniyePolotna: 'Горизонтально',
      shieldType: 'Тип_3',
      colorShieldId: 2,
      colorShieldName: 'RAL 8017',
      heightTopPart: '150',
      heightLowerPart: '200',
      widthSidePart: '0',
      assortmentSideGrilleNetId: 13,
      grilleLocation: 'Возле петель',
      assortmentHeightUpperNetId: 11,
      assortmentHeightLowerNetId: 12,
      netWidthProviderTop: 'executor',
      netWidthProviderLower: 'customer',
      netWidthProviderSide: 'executor',
      upperGrilleNetImage: 'https://backend.test/uploads/upper.png',
      lowerGrilleNetImage: 'https://backend.test/uploads/lower.png',
      idFacade: 5,
      materialSupplierFacade: 'Кровельный центр',
      materialFacade: 'Профлист С-20',
      formFacade: '',
      thicknessFacade: '0.45',
      typeOfCoatingFacade: 'Глянец',
      colorFacade: 'RAL 7004',
      colorFacadeHex: '#704214',
      colorFacadeImage: '/uploads/colors/wood.jpg',
      colorFacadeReverseHex: '#D7D5C6',
      colorFacadeReverseImage: '/uploads/colors/reverse.jpg',
      idYard: 12,
      materialSupplierYard: 'Кровельный центр',
      materialYard: 'Сайдинг «Бревно»',
      formYard: 'Гладкая',
      thicknessYard: '',
      typeOfCoatingYard: 'Глянец',
      colorYard: 'RAL 9003',
      priceRetail: '18500',
      priceDealer: '12500',
      visitedPages: [
        'page1', 'page2', 'page2_facade_siding', 'page2_facade_profnastil',
        'page2_yard_siding', 'page2_yard_profnastil', 'page5', 'page3', 'page6',
        'page7', 'page9', 'page_lock_type', 'page10', 'page11', 'page12',
      ],
      activePage: 'page12',
    }

    it('восстанавливает все поля из API-ответа', () => {
      calc.loadFromApi(fullApiData)

      expect(calc.number.value).toBe(42)
      expect(calc.fillSide.value).toBe(2)
      expect(calc.materialFacadeGlob.value).toBe('profnastil')
      expect(calc.materialYardGlob.value).toBe('siding')
      expect(calc.hasStolby.value).toBe(1)
      expect(calc.openingOptionId.value).toBe(2)
      expect(calc.assortmentJumperId.value).toBe(11)
      expect(calc.isTherePen.value).toBe(1)
      expect(calc.isThereLock.value).toBe(0)
      expect(calc.isThereLockName.value).toBe('Нет')
      expect(calc.widthProyema.value).toBe('1100')
      expect(calc.shieldType.value).toBe('upperAndLowerNet')
      expect(calc.heightTopPart.value).toBe('150')
      expect(calc.assortmentHeightUpperNetId.value).toBe(11)
      expect(calc.assortmentHeightLowerNetId.value).toBe(12)
      expect(calc.assortmentSideGrilleNetId.value).toBe(13)
      expect(calc.netWidthProviderTop.value).toBe('executor')
      expect(calc.netWidthProviderLower.value).toBe('customer')
      expect(calc.netWidthProviderSide.value).toBe('executor')
      expect(calc.upperGrilleNetImage.value).toBe('https://backend.test/uploads/upper.png')
      expect(calc.lowerGrilleNetImage.value).toBe('https://backend.test/uploads/lower.png')
      expect(calc.idFacade.value).toBe(5)
      expect(calc.colorFacadeHex.value).toBe('#704214')
      expect(calc.colorFacadeImage.value).toBe('/uploads/colors/wood.jpg')
      expect(calc.colorFacadeReverseHex.value).toBe('#D7D5C6')
      expect(calc.colorFacadeReverseImage.value).toBe('/uploads/colors/reverse.jpg')
      expect(calc.idYard.value).toBe(12)
      expect(calc.priceRetail.value).toBe('18500')
    })

    it('игнорирует legacy-ключи клиента из API', () => {
      calc.loadFromApi({
        clientName: 'Legacy',
        calculationName: 'Legacy',
      } as never)

      expect('clientName' in calc).toBe(false)
      expect('calculationName' in calc).toBe(false)
    })

    it('отправляет канонический ID сортамента перемычки', () => {
      calc.assortmentJumperId.value = 11

      const payload = calc.getFullSavePayload()

      expect(payload.assortmentJumperId).toBe(11)
      expect(payload).not.toHaveProperty('peremichkaSortamentId')
    })

    it('отправляет все девять канонических полей подтипа рамы', () => {
      calc.heightTopPart.value = '150'
      calc.heightLowerPart.value = '200'
      calc.widthSidePart.value = '75'
      calc.assortmentHeightUpperNetId.value = 11
      calc.assortmentHeightLowerNetId.value = 12
      calc.assortmentSideGrilleNetId.value = 13
      calc.netWidthProviderTop.value = 'executor'
      calc.netWidthProviderLower.value = 'customer'
      calc.netWidthProviderSide.value = 'executor'

      expect(calc.getFullSavePayload()).toMatchObject({
        heightTopPart: '150',
        heightLowerPart: '200',
        widthSidePart: '75',
        assortmentHeightUpperNetId: 11,
        assortmentHeightLowerNetId: 12,
        assortmentSideGrilleNetId: 13,
        netWidthProviderTop: 'executor',
        netWidthProviderLower: 'customer',
        netWidthProviderSide: 'executor',
      })
    })

    it.each([
      ['Type1 (60 мм)', '1'],
      ['Type2 (50 мм)', '2'],
    ])('сохраняет и повторно загружает девять полей подтипа рамы для %s', (_label, modelId) => {
      const subtypePayload = {
        modelId,
        heightTopPart: '150',
        heightLowerPart: '200',
        widthSidePart: '75',
        assortmentHeightUpperNetId: 11,
        assortmentHeightLowerNetId: 12,
        assortmentSideGrilleNetId: 13,
        netWidthProviderTop: 'executor',
        netWidthProviderLower: 'customer',
        netWidthProviderSide: 'executor',
      }

      calc.loadFromApi(subtypePayload)
      const savedPayload = calc.getFullSavePayload()

      expect(savedPayload).toMatchObject(subtypePayload)

      calc.reset()
      calc.loadFromApi(savedPayload)

      expect(calc.heightTopPart.value).toBe('150')
      expect(calc.heightLowerPart.value).toBe('200')
      expect(calc.widthSidePart.value).toBe('75')
      expect(calc.assortmentHeightUpperNetId.value).toBe(11)
      expect(calc.assortmentHeightLowerNetId.value).toBe(12)
      expect(calc.assortmentSideGrilleNetId.value).toBe(13)
      expect(calc.netWidthProviderTop.value).toBe('executor')
      expect(calc.netWidthProviderLower.value).toBe('customer')
      expect(calc.netWidthProviderSide.value).toBe('executor')
    })

    it.each([
      ['null', null],
      ['пустую строку', ''],
    ])('сохраняет %s как пустого поставщика сетки через загрузку и повторное сохранение', (_label, emptyProvider) => {
      calc.loadFromApi({
        modelId: '2',
        shieldType: 'Тип_3',
        heightTopPart: '150',
        assortmentHeightUpperNetId: '',
        netWidthProviderTop: emptyProvider,
        netWidthProviderLower: emptyProvider,
        netWidthProviderSide: emptyProvider,
      })

      const savedPayload = calc.getFullSavePayload()
      expect(savedPayload).toMatchObject({
        heightTopPart: '150',
        assortmentHeightUpperNetId: null,
        netWidthProviderTop: '',
        netWidthProviderLower: '',
        netWidthProviderSide: '',
      })

      calc.reset()
      calc.loadFromApi(savedPayload)

      expect(calc.heightTopPart.value).toBe('150')
      expect(calc.assortmentHeightUpperNetId.value).toBeNull()
      expect(calc.netWidthProviderTop.value).toBe('')
      expect(calc.netWidthProviderLower.value).toBe('')
      expect(calc.netWidthProviderSide.value).toBe('')
    })

    it('корректно обрабатывает numeric-поля (строгие числа)', () => {
      calc.loadFromApi({
        hasStolby: '1',
        openingOptionId: '2',
        isTherePen: '1',
      })

      expect(calc.hasStolby.value).toBe(1)
      expect(typeof calc.hasStolby.value).toBe('number')
    })

    it('игнорирует legacy lockComponentIds из get-data', () => {
      calc.loadFromApi({
        lockComponentIds: '[2,5]',
        lockComponentsInstalled: 'Устанавливает заказчик',
      })

      expect(calc.lockComponentIds.value).toEqual([])
      expect(calc.lockComponentsInstalled.value).toBe('manufacturer')
    })

    it('из get-data восстанавливает root-комплект и дополнительную ручку, но не сохраняет legacy-ручку комплекта', () => {
      const retainedKeys = [
        'isTherePen',
        'additionalPenId',
        'penColorId',
      ] as const
      const furniturePayload = {
        isThereLock: 0,
        providesLock: 'Предоставляет заказчик',
        lockInstaller: 'Выполняет заказчик',
        lockSetId: 101,
        lockComponentIds: '[102,103]',
        lockComponentsInstalled: 'Устанавливает заказчик',
        lockPenId: 104,
        lockPenColorId: 105,
        isTherePen: 1,
        additionalPenId: 106,
        penProvided: 'Предоставляет изготовитель',
        penInstalled: 'Устанавливает заказчик',
        penColorId: 107,
        isThereDoorCloser: 1,
        doorCloserId: 108,
        doorCloserProvided: 'Предоставляет заказчик',
        doorCloserInstalled: 'Устанавливает заказчик',
        isThereBumper: 0,
        bumperId: 109,
        bumperProvided: 'Предоставляет изготовитель',
        bumperInstalled: 'Устанавливает изготовитель',
        isThereSkud: 1,
        skudId: 110,
        skudIds: '[110,111]',
        skudProvided: 'Предоставляет заказчик',
        skudInstalled: 'Устанавливает заказчик',
      }

      calc.loadFromApi(furniturePayload)
      const savedPayload = calc.getFullSavePayload()
      expect(Object.fromEntries(retainedKeys.map(key => [key, savedPayload[key]]))).toEqual(
        Object.fromEntries(retainedKeys.map(key => [key, furniturePayload[key]])),
      )
      expect(savedPayload).toMatchObject({ penProvidedCode: 'manufacturer', penInstalledCode: 'customer' })
      expect(savedPayload).not.toHaveProperty('penProvided')
      expect(savedPayload).not.toHaveProperty('penInstalled')
      expect(savedPayload).toMatchObject({ lockPenMaterialItemId: null, lockPenColorId: null })
      expect(savedPayload).toMatchObject({
        lockSetId: 101,
        providesLockCode: 'customer',
        lockInstallerCode: 'customer',
      })
      expect(calc.isThereLock.value).toBe(1)
      expect(calc.isThereLockName.value).toBe('Есть')
      for (const key of ['lockComponentIds', 'doorCloserId', 'bumperId', 'skudId', 'skudIds']) {
        expect(savedPayload).not.toHaveProperty(key)
      }
    })

    it('root-комплект определяет наличие и не перезаписывается standalone composition', () => {
      calc.applyAccessoryComposition({
        lockVersion: 2,
        lockComponents: [{ materialItemId: 2, relationRole: 'lock_component_installation' }],
        skud: [], doorClosers: [], bumpers: [], orderTotals: { priceRetail: 0, priceDealer: 0 },
      } as never)

      calc.loadFromApi({
        lockSetId: 7,
        providesLock: 'Предоставляет изготовитель',
        lockInstaller: 'Выполняет заказчик',
      })

      expect(calc.lockSetId.value).toBe(7)
      expect(calc.isThereLock.value).toBe(1)
      expect(calc.isThereLockName.value).toBe('Есть')
      expect(calc.providesLock.value).toBe('manufacturer')
      expect(calc.lockInstaller.value).toBe('customer')
      expect(calc.getAccessorySelections().lockComponents).toEqual([
        { role: 'lock_component', materialItemId: 2, providedByManufacturer: false, installedByManufacturer: true },
      ])
    })

    it('пустой root lockSetId означает отсутствие комплекта даже при standalone component', () => {
      calc.applyAccessoryComposition({
        lockVersion: 2,
        lockComponents: [{ materialItemId: 2, relationRole: 'lock_component' }],
        skud: [], doorClosers: [], bumpers: [], orderTotals: { priceRetail: 0, priceDealer: 0 },
      } as never)

      calc.loadFromApi({ lockSetId: null, providesLock: null, lockInstaller: null })

      expect(calc.isThereLock.value).toBe(0)
      expect(calc.isThereLockName.value).toBe('Нет')
      expect(calc.lockComponentIds.value).toEqual([2])
    })

    it('при materialYardGlob=null оставляет null (при Одна сторона)', () => {
      calc.loadFromApi({
        fillSide: 'Одна сторона',
        materialYardGlob: null,
      })

      expect(calc.materialYardGlob.value).toBeNull()
    })

    it('visitedPages содержит все шаги после загрузки (доступ к любому шагу)', () => {
      calc.loadFromApi(fullApiData)

      const allPages = [
        'page2', 'page2_facade_siding', 'page2_facade_profnastil',
        'page2_yard_siding', 'page2_yard_profnastil', 'page5', 'page3',
        'page7', 'page9', 'page_lock_type', 'page10', 'page12',
      ]

      for (const page of allPages) {
        expect(calc.isPageAccessible(page)).toBe(true)
      }
      expect(calc.isPageAccessible('page11')).toBe(false)
      expect(calc.isPageAccessible('page6')).toBe(false)
    })

    it('при редактировании пустого заказа — доступны только достигнутые этапы', () => {
      calc.loadFromApi({
        orderId: 42,
        visitedPages: ['page1'],
        activePage: 'page2',
      })

      expect(calc.isPageAccessible('page1')).toBe(false)
      expect(calc.isPageAccessible('page7')).toBe(true)
      expect(calc.isPageAccessible('page2')).toBe(true)
      expect(calc.isPageAccessible('page5')).toBe(true)
      expect(calc.isPageAccessible('page6')).toBe(false)
      expect(calc.isPageAccessible('page3')).toBe(true)
      expect(calc.isPageAccessible('page_painting')).toBe(false)
      expect(calc.isPageAccessible('page12')).toBe(false)
    })

    it('для type2 при редактировании восстанавливает реальный маршрут заполнения с первого шага', () => {
      calc.loadFromApi({
        orderId: 42,
        modelId: '2',
        providesMaterial: 'Предоставляет изготовитель',
        providesPaint: 'Предоставляет изготовитель',
        doesPaintingFrame: 'Выполняет изготовитель',
        fillSide: 'Одна сторона',
        materialFacadeGlob: 'Профлист',
        idFacade: 5,
        openingOptionId: 1,
        raspolozheniyePolotna: 'Вертикально',
        widthProyema: '1000',
        heightProyema: '2000',
        isThereLock: 1,
        isTherePen: 0,
      })

      expect(calc.activePage.value).toBe('page7')
      expect(calc.isPageAccessible('page1')).toBe(false)
      expect(calc.isPageAccessible('page7')).toBe(true)
      expect(calc.isPageAccessible('page2')).toBe(true)
      expect(calc.isPageAccessible('page2_facade_profnastil')).toBe(true)
      expect(calc.isPageAccessible('page5')).toBe(true)
      expect(calc.visitedPages.value.indexOf('page2_facade_profnastil'))
        .toBeGreaterThan(calc.visitedPages.value.indexOf('page5'))
    })

    it('для type2 отбрасывает retired page_lock_components, сохраняя доступ к валидному шагу замка', () => {
      calc.applyAccessoryComposition({
        lockVersion: 2,
        lockComponents: [{ materialItemId: 2, relationRole: 'lock_component' }],
        skud: [], doorClosers: [], bumpers: [], orderTotals: { priceRetail: 0, priceDealer: 0 },
      } as never)
      calc.loadFromApi({
        orderId: 42,
        modelId: '2',
        visitedPages: [
          'page1', 'page2', 'page5', 'page3', 'page6',
          'page7', 'page9', 'page_lock_type', 'page_lock_components', 'page10', 'page11', 'page12',
        ],
        activePage: 'page_lock_components',
        providesMaterial: 'Предоставляет изготовитель',
        providesPaint: 'Предоставляет изготовитель',
        doesPaintingFrame: 'Выполняет изготовитель',
        fillSide: 'Одна сторона',
        materialFacadeGlob: 'Профлист',
        idFacade: 5,
        openingOptionId: 1,
        raspolozheniyePolotna: 'Вертикально',
        widthProyema: '1000',
        heightProyema: '2000',
        isThereLock: 1,
        providesLock: 'Предоставляет изготовитель',
        lockSetId: 7,
        lockComponentIds: '[2]',
        lockComponentsInstalled: 'Устанавливает изготовитель',
        isTherePen: 0,
        priceRetail: '1000',
      })

      expect(calc.activePage.value).toBe('page7')
      expect(calc.activePage.value).not.toBe('page_lock_components')
      expect(calc.isPageAccessible('page_lock_type')).toBe(true)
      expect(calc.isPageAccessible('page_lock_components')).toBe(false)
      expect(calc.visitedPages.value).not.toContain('page_lock_components')
      expect(calc.visitedPages.value.indexOf('page9'))
        .toBeLessThan(calc.visitedPages.value.indexOf('page_lock_type'))
    })

    it('при сохранённом page11 и уже рассчитанной цене открывает page12', () => {
      calc.loadFromApi({
        orderId: 42,
        visitedPages: ['page1', 'page2', 'page3', 'page5', 'page6', 'page7', 'page9', 'page10', 'page11'],
        activePage: 'page11',
        priceRetail: '19978.49',
        priceDealer: '17980.64',
        providesMaterial: 'Предоставляет изготовитель',
        providesPaint: 'Предоставляет изготовитель',
        doesPaintingFrame: 'Выполняет изготовитель',
        fillSide: 'Одна сторона',
        shieldType: 'Тип_1',
        openingOptionId: 1,
        raspolozheniyePolotna: 'Вертикально',
        widthProyema: '1000',
        heightProyema: '2000',
        isThereLock: 1,
        isTherePen: 0,
      })

      expect(calc.activePage.value).toBe('page12')
      expect(calc.isPageAccessible('page12')).toBe(true)
    })
  })

  describe('rebuildSummaryBlocks (через loadFromApi)', () => {
    it('сводка отражает состояние после loadFromApi', () => {
      calc.loadFromApi({
        orderId: 42,
        fillSide: 'Две стороны',
        materialFacadeGlob: 'Сайдинг',
        materialYardGlob: 'Профлист',
        isThereLock: 1,
      })

      const blockNames = calc.data.value.map(b => b.blockName)

      expect(blockNames).not.toContain('Вариант изготовления')
      expect(blockNames).toContain('Заполнение')
      expect(blockNames).toContain('Столбы / вариант открытия / перемычка')
      expect(blockNames).toContain('Замок')
      expect(blockNames).not.toContain('Клиент')

      const fillBlock = calc.data.value.find(b => b.blockName === 'Заполнение')
      expect(fillBlock?.params.map(p => p.name)).toContain('Материал заполнения (двор)')
    })
  })

  describe('getBaseSavePayload', () => {
    it('saves the primer substep under the existing painting server stage', () => {
      calc.number.value = 42
      calc.productRowId.value = 7
      calc.modelId.value = '1'
      calc.setActivePage('page_priming')

      expect(calc.getBaseSavePayload().reachedStep).toBe('page_painting')
      expect(calc.activePage.value).toBe('page_priming')
      expect(JSON.parse(calc.getBaseSavePayload().visitedPages)).toContain('page_priming')
    })

    it('возвращает orderId, productRowId, modelId, reachedStep, visitedPages', () => {
      calc.number.value = 42
      calc.productRowId.value = 7
      calc.modelId.value = '1'
      calc.setActivePage('page5')

      const payload = calc.getBaseSavePayload()

      expect(payload).toEqual({
        orderId: 42,
        productRowId: 7,
        modelId: '1',
        reachedStep: 'page5',
        visitedPages: JSON.stringify(calc.visitedPages.value),
        manufacturerFacadeId: null,
        colorFacadeId: null,
        manufacturerYardId: null,
        colorYardId: null,
      })
      expect(JSON.parse(payload.visitedPages)).toContain('page5')
    })

    it('отклоняет сохранение без контекста текущей позиции', () => {
      calc.orderId.value = null
      calc.productRowId.value = null

      expect(() => calc.getBaseSavePayload()).toThrow('Не указан корректный orderId текущей позиции.')

      calc.orderId.value = 42
      expect(() => calc.getBaseSavePayload()).toThrow('Не указан корректный productRowId текущей позиции.')
    })

    it('возвращает проверенный контекст текущей позиции для API-операций', () => {
      expect(calc.getCurrentProductRowContext()).toEqual({
        orderId: 42,
        productRowId: 7,
        modelId: '1',
      })
    })

    it('getFullSavePayload сохраняет root-комплект, но не дублирует standalone комплектующие', () => {
      calc.number.value = 42
      calc.modelId.value = '2'
      calc.setActivePage('page12')
      calc.lockSetId.value = 7
      calc.lockPenId.value = 3
      calc.lockPenColorId.value = 5
      calc.providesLock.value = 'customer'
      calc.lockInstaller.value = 'manufacturer'
      calc.lockComponentIds.value = [2, 4]
      calc.lockComponentsInstalled.value = 'customer'
      calc.addons.value.doorCloser.isThere = 1
      calc.addons.value.doorCloser.itemId = 9
      calc.addons.value.skud.itemIds = [10, 11]

      const payload = calc.getFullSavePayload()

      expect(payload).toMatchObject({
        orderId: 42,
        modelId: '2',
        reachedStep: 'page12',
        lockPenMaterialItemId: null,
        lockPenColorId: null,
        lockSetId: 7,
        providesLockCode: 'customer',
        lockInstallerCode: 'manufacturer',
      })
      const legacyAccessoryKeys = [
        'isThereLock', 'isThereLockName', 'lockComponentIds', 'lockComponentsInstalled',
        'isThereDoorCloser', 'doorCloserId', 'doorCloserProvided', 'doorCloserInstalled',
        'isThereBumper', 'bumperId', 'bumperProvided', 'bumperInstalled',
        'isThereSkud', 'skudId', 'skudIds', 'skudProvided', 'skudInstalled',
      ]
      legacyAccessoryKeys.forEach(key => expect(payload).not.toHaveProperty(key))
      expect(payload).not.toHaveProperty('materialSupplierFacade')
      expect(payload).not.toHaveProperty('materialSupplierYard')
    })

    it('preserves customer lock roles without lockSetId when saving two pens', () => {
      calc.lockSetId.value = null
      calc.providesLock.value = 'customer'
      calc.lockInstaller.value = 'manufacturer'
      calc.additionalPenSidesConfigured.value = 1
      calc.additionalPenStreetId.value = 7
      expect(calc.getFullSavePayload()).toMatchObject({ providesLockCode: 'customer', lockInstallerCode: 'manufacturer', additionalPenSidesConfigured: 1, additionalPenStreetId: 7 })
    })

    it('getFullSavePayload повторно отправляет очищенные root-поля после reload без комплекта', () => {
      calc.loadFromApi({
        lockSetId: null,
        providesLock: null,
        lockInstaller: null,
      })

      expect(calc.getFullSavePayload()).toMatchObject({
        lockSetId: null,
      })
      expect(calc.getFullSavePayload()).not.toHaveProperty('providesLock')
      expect(calc.getFullSavePayload()).not.toHaveProperty('lockInstaller')
      expect(calc.getFullSavePayload()).toMatchObject({ providesLockCode: 'manufacturer', lockInstallerCode: 'manufacturer' })
    })

    it('сериализует полный состав комплектующих только для composition API', () => {
      calc.accessoryCompositionLockVersion.value = 8
      calc.lockSetId.value = 7
      calc.lockComponentIds.value = [2, 4]
      calc.providesLock.value = 'manufacturer'
      calc.lockComponentsInstalled.value = 'customer'
      calc.addons.value.doorCloser = {
        isThere: 1,
        itemId: 9,
        itemIds: [9],
        marking: '',
        provided: 'customer',
        installed: 'manufacturer',
      }
      const form = useWicketFormStore()
      form.replaceAccessorySelectionIds('lock_component', [2, 4])
      form.setAccessoryGroupProvided('lock_component', true)
      form.setAccessoryGroupInstalled('lock_component', false)
      form.replaceAccessorySelectionIds('door_closer', [9])
      form.setAccessoryGroupProvided('door_closer', false)
      form.setAccessoryGroupInstalled('door_closer', true)

      expect(calc.getAccessoryCompositionPayload()).toEqual({
        orderId: 42,
        productRowId: 7,
        lockVersion: 8,
        lockComponents: [
          { role: 'lock_component', materialItemId: 2, providedByManufacturer: true, installedByManufacturer: false },
          { role: 'lock_component', materialItemId: 4, providedByManufacturer: true, installedByManufacturer: false },
        ],
        skud: [],
        doorClosers: [
          { role: 'door_closer', materialItemId: 9, providedByManufacturer: false, installedByManufacturer: true },
        ],
        bumpers: [],
      })
    })

    it('сохраняет complete composition после появления контекста и применяет канонический ответ', async () => {
      calc.accessoryCompositionLockVersion.value = 8
      apiMocks.saveWicketAccessoryComposition.mockResolvedValue({
        lockVersion: 9,
        lockComponents: [], skud: [], doorClosers: [], bumpers: [],
        orderTotals: { priceRetail: 0, priceDealer: 0 },
      })

      await calc.saveAccessoryComposition()

      expect(apiMocks.saveWicketAccessoryComposition).toHaveBeenCalledWith({
        orderId: 42,
        productRowId: 7,
        lockVersion: 8,
        lockComponents: [], skud: [], doorClosers: [], bumpers: [],
      })
      expect(calc.accessoryCompositionLockVersion.value).toBe(9)
    })

    it('не применяет отложенный ответ composition после перехода на другую позицию', async () => {
      calc.accessoryCompositionLockVersion.value = 8
      let resolveSave!: (value: WicketAccessoryCompositionResponse) => void
      const emptyComposition = (lockVersion: number): WicketAccessoryCompositionResponse => ({
        lockVersion,
        lockComponents: [], skud: [], doorClosers: [], bumpers: [],
        orderTotals: { priceRetail: 0, priceDealer: 0 },
      })
      apiMocks.saveWicketAccessoryComposition.mockImplementation(() => new Promise(resolve => { resolveSave = resolve }))

      const saving = calc.saveAccessoryComposition()
      calc.productRowId.value = 99
      calc.accessoryCompositionLockVersion.value = 20
      resolveSave(emptyComposition(9))
      await saving

      expect(calc.productRowId.value).toBe(99)
      expect(calc.accessoryCompositionLockVersion.value).toBe(20)
    })

    it('не сохраняет вычисляемый внешний вид заполнения в payload заказа', () => {
      calc.colorFacadeHex.value = '#704214'
      calc.colorFacadeImage.value = '/uploads/colors/wood.jpg'

      const payload = calc.getFullSavePayload()

      expect(payload).not.toHaveProperty('colorFacadeHex')
      expect(payload).not.toHaveProperty('colorFacadeImage')
    })
  })

  it('roundtrips canonical numeric painting IDs without writing the compatibility alias or behavior flags', () => {
    calc.loadFromApi({ paintId: '7', paintColorId: '92', paintSelection: { isFixedColor: true, requiresColorNote: false, isPaintAvailable: true } })
    expect(calc.getFullSavePayload()).toMatchObject({ paintId: 7, paintColorId: 92 })
    expect(calc.getFullSavePayload()).not.toHaveProperty('colorShieldId')
    expect(calc.getFullSavePayload()).not.toHaveProperty('paintSelection')
    calc.loadFromApi({ paintId: null, paintColorId: null })
    expect(calc.getFullSavePayload()).toMatchObject({ paintId: null, paintColorId: null })
  })

  describe('reset', () => {
    it('сбрасывает все поля к дефолтным значениям', () => {
      calc.number.value = '123'
      calc.fillSide.value = 2
      calc.colorFacadeHex.value = '#704214'
      calc.colorFacadeImage.value = '/uploads/colors/wood.jpg'

      calc.reset()

      expect(calc.number.value).toBe('')
      expect(calc.fillSide.value).toBe(1)
      expect(calc.colorFacadeHex.value).toBe('')
      expect(calc.colorFacadeImage.value).toBe('')
      expect(calc.data.value).toHaveLength(0)
      expect(calc.visitedPages.value).toHaveLength(0)
    })
  })
})

it('hydrates nullable legacy louver parameters without changing a full save snapshot', () => {
 setActivePinia(createPinia())
 const calc = useCalculation(); calc.orderId.value = 42; calc.productRowId.value = 7; calc.modelId.value = '6'
 calc.loadFromApi({ modelId: '6', idFacade: 99, louverMaterialIsLegacy: true, louverBottomGap: null, louverTopGap: null, louverLamellaCount: null })
 expect(calc.louverMaterialIsLegacy.value).toBe(true)
 expect(calc.getFullSavePayload()).toMatchObject({ louverBottomGap: null, louverTopGap: null, louverLamellaCount: null })
})
it('hydrates database decimal louver offsets and counts as numbers', () => {
 setActivePinia(createPinia())
 const calc = useCalculation(); calc.orderId.value = 42; calc.productRowId.value = 7; calc.modelId.value = '6'
 calc.loadFromApi({ modelId: '6', idFacade: 71, louverMaterialIsLegacy: 0, louverBottomGap: '2.00', louverTopGap: '0.00', louverLamellaCount: '12' })
 expect(calc.louverMaterialIsLegacy.value).toBe(false)
 expect(calc.louverBottomGap.value).toBe(2)
 expect(calc.louverTopGap.value).toBe(0)
 expect(calc.louverLamellaCount.value).toBe(12)
 expect(calc.getFullSavePayload()).toMatchObject({ louverBottomGap: 2, louverTopGap: 0, louverLamellaCount: 12 })
})
