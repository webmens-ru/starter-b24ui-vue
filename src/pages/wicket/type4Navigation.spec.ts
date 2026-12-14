import { describe, it, expect } from 'vitest'
import { getNextPage, getPrevPage, type Type4NavState, type4Route } from './type4Route'

function state(overrides: Partial<Type4NavState> = {}): Type4NavState {
  return {
    modelId: '4',
    materialFacadeGlob: 'lamella',
    fillSide: 1,
    materialYardGlob: null,
    isThereLock: 1,
    providesLock: 'Предоставляет изготовитель',
    availableSections: ['page_door_closer', 'page_bumper', 'page_skud'],
    ...overrides,
  }
}

describe('type4Navigation', () => {
  describe('getNextPage — все ветки переключений', () => {
    describe('page2 → facade (всегда ламель)', () => {
      it('page2 → page2_facade_lamel', () => {
        expect(getNextPage('page2', state())).toBe('page2_facade_lamel')
      })
    })

    describe('page2_facade_lamel → yard или page3 (сторона заполнения)', () => {
      it('opens the concave-side step only for the supported profile', () => {
        const supported = state({ lamelConcaveSideSelectable: true })
        expect(getNextPage('page2_facade_lamel', supported)).toBe('page2_lamel_concave_side')
        expect(getNextPage('page2_lamel_concave_side', supported)).toBe('page_painting')
        expect(getPrevPage('page2_lamel_concave_side', supported)).toBe('page2_facade_lamel')
        expect(getPrevPage('page_painting', supported)).toBe('page2_lamel_concave_side')
        expect(type4Route.menu(supported).map(item => item.page)).not.toContain('page2_lamel_concave_side')
      })
      it('Одна сторона → page_painting (пропуск yard)', () => {
        expect(getNextPage('page2_facade_lamel', state({ fillSide: 1 }))).toBe('page_painting')
      })
      it('старое двойное заполнение не открывает второй слой', () => {
        expect(getNextPage('page2_facade_lamel', state({
          fillSide: 2,
          materialYardGlob: 'lamella',
        }))).toBe('page_painting')
      })
    })

    describe('page2_yard_lamel → page_painting', () => {
      it('yard_lamel → page_painting', () => {
        expect(getNextPage('page2_yard_lamel', state())).toBeNull()
      })
    })

    describe('page9 → lock или page10 (замок)', () => {
      it('Замок есть + изготовитель → page_lock_type', () => {
        expect(getNextPage('page9', state({ isThereLock: 1, providesLock: 'manufacturer' }))).toBe('page_lock_type')
      })
      it('Замок есть + заказчик → page10 (пропуск выбора комплекта)', () => {
        expect(getNextPage('page9', state({ isThereLock: 1, providesLock: 'customer' }))).toBe('page10')
      })
      it('Замок нет (id=0) → page10 напрямую', () => {
        expect(getNextPage('page9', state({ isThereLock: 0 }))).toBe('page10')
      })
    })

    describe('линейная последовательность', () => {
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
  })

  describe('getPrevPage — обратная навигация', () => {
    describe('facade → page2', () => {
      it('page2_facade_lamel → page2', () => {
        expect(getPrevPage('page2_facade_lamel', state())).toBe('page2')
      })
    })

    describe('yard → facade', () => {
      it('page2_yard_lamel → page2_facade_lamel', () => {
        expect(getPrevPage('page2_yard_lamel', state())).toBeNull()
      })
    })

    describe('page_painting → facade или yard (по fillSide)', () => {
      it('Одна сторона → page2_facade_lamel', () => {
        expect(getPrevPage('page_painting', state({ fillSide: 1 }))).toBe('page2_facade_lamel')
      })
      it('старое двойное заполнение не открывает второй слой', () => {
        expect(getPrevPage('page_painting', state({
          fillSide: 2,
          materialYardGlob: 'lamella',
        }))).toBe('page2_facade_lamel')
      })
    })

    describe('page10 / page_lock_type → page9', () => {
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
    })

    describe('линейная последовательность', () => {
      it('page2 → page3', () => {
        expect(getPrevPage('page2', state())).toBe('page3')
      })
      it('первый шаг page7 → null', () => {
        expect(getPrevPage('page7', state())).toBeNull()
      })
    })
  })

  it('исключает самостоятельные аксессуары из меню и переходов', () => {
    const menuPages = type4Route.menu(state()).map(item => item.page)

    expect(menuPages).not.toEqual(expect.arrayContaining([
      'page_lock_components', 'page_door_closer', 'page_bumper', 'page_skud',
    ]))
    expect(menuPages).toEqual(expect.arrayContaining(['page9', 'page10']))
    expect(getNextPage('page9', state({ isThereLock: 0 }))).toBe('page10')
    expect(getNextPage('page_lock_type', state())).toBe('page10')
    expect(getPrevPage('page10', state())).toBe('page_lock_type')
    expect(getNextPage('page10', state())).toBe('page_cover_strip')
    expect(getPrevPage('page12', state())).toBeNull()
    expect(menuPages).not.toContain('page11')
  })
})
