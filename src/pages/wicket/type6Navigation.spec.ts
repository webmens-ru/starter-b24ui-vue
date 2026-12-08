import { describe, it, expect } from 'vitest'
import { getNextPage, getPrevPage, type Type6NavState, type6Route } from './type6Route'

function state(overrides: Partial<Type6NavState> = {}): Type6NavState {
  return {
    modelId: '6',
    materialFacadeGlob: 'louver',
    fillSide: 1,
    materialYardGlob: null,
    isThereLock: 1,
    providesLock: 'Предоставляет изготовитель',
    availableSections: ['page_door_closer', 'page_bumper', 'page_skud'],
    ...overrides,
  }
}

describe('type6Navigation', () => {
  describe('getNextPage', () => {
    it('page2 → page2_facade_zhalyuzi', () => {
      expect(getNextPage('page2', state())).toBe('page2_facade_zhalyuzi')
    })
    it('material → layout (single street side)', () => {
      expect(getNextPage('page2_facade_zhalyuzi', state())).toBe('page2_facade_zhalyuzi_layout')
      expect(getNextPage('page2_facade_zhalyuzi_layout', state())).toBe('page_painting')
    })
    it('Замок есть + изготовитель → page_lock_type', () => {
      expect(getNextPage('page9', state({ isThereLock: 1, providesLock: 'manufacturer' }))).toBe('page_lock_type')
    })
    it('Замок есть + заказчик → page10', () => {
        expect(getNextPage('page9', state({ isThereLock: 1, providesLock: 'customer' }))).toBe('page10')
    })
    it('Замок нет → page10', () => {
      expect(getNextPage('page9', state({ isThereLock: 0 }))).toBe('page10')
    })
    it('удалённый page1 отсутствует в маршруте', () => {
      expect(getNextPage('page1', state())).toBeNull()
    })
    it('page5 → page3', () => {
      expect(getNextPage('page5', state())).toBe('page3')
    })
    it('page_lock_type → page10', () => {
      expect(getNextPage('page_lock_type', state())).toBe('page10')
    })
    it('page12 → null', () => {
      expect(getNextPage('page12', state())).toBeNull()
    })
  })

  describe('getPrevPage', () => {
    it('page2_facade_zhalyuzi → page2', () => {
      expect(getPrevPage('page2_facade_zhalyuzi', state())).toBe('page2')
    })
    it('page_painting → page2_facade_zhalyuzi', () => {
      expect(getPrevPage('page_painting', state())).toBe('page2_facade_zhalyuzi_layout')
      expect(getPrevPage('page2_facade_zhalyuzi_layout', state())).toBe('page2_facade_zhalyuzi')
    })
    it('page_lock_type → page9', () => {
      expect(getPrevPage('page_lock_type', state())).toBe('page9')
    })
    it('page10, замок есть + изготовитель → page_lock_type', () => {
      expect(getPrevPage('page10', state({ isThereLock: 1, providesLock: 'manufacturer' }))).toBe('page_lock_type')
    })
    it('page10, замок есть + заказчик → page9', () => {
        expect(getPrevPage('page10', state({ isThereLock: 1, providesLock: 'customer' }))).toBe('page9')
    })
    it('page10, замок нет → page9', () => {
      expect(getPrevPage('page10', state({ isThereLock: 0 }))).toBe('page9')
    })
    it('page2 → page3', () => {
      expect(getPrevPage('page2', state())).toBe('page3')
    })
    it('первый шаг page7 → null', () => {
      expect(getPrevPage('page7', state())).toBeNull()
    })
  })

  it('исключает самостоятельные аксессуары из меню и переходов', () => {
    const menuPages = type6Route.menu(state()).map(item => item.page)

    expect(menuPages).not.toEqual(expect.arrayContaining([
      'page_lock_components', 'page_door_closer', 'page_bumper', 'page_skud',
    ]))
    expect(menuPages).toEqual(expect.arrayContaining(['page9', 'page10']))
    expect(getNextPage('page9', state({ isThereLock: 0 }))).toBe('page10')
    expect(getNextPage('page_lock_type', state())).toBe('page10')
    expect(getPrevPage('page10', state())).toBe('page_lock_type')
    expect(getNextPage('page10', state())).toBe('page_cover_strip')
    expect(getPrevPage('page12', state())).toBe('page_additional_materials')
    expect(menuPages).not.toContain('page11')
  })
})

it('does not offer an orientation step for horizontal louvers', () => {
 expect(getNextPage('page3', state())).toBe('page2')
 expect(getPrevPage('page2', state())).toBe('page3')
})

it('marks louver filling incomplete after geometry or draft invalidation', () => {
 expect(type6Route.validations(state({ fillingNeedsRecalculation: true, fillSide: 1, idFacade: 71 })).get('page2')?.valid).toBe(false)
})
