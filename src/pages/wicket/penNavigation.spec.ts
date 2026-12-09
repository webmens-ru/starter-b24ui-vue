import { describe, expect, it } from 'vitest'
import { type1Route } from './type1Route'
import { type2Route } from './type2Route'
import { type3Route } from './type3Route'
import { type4Route } from './type4Route'
import { type5Route } from './type5Route'
import { type6Route } from './type6Route'
import { type7Route } from './type7Route'
import { type8Route } from './type8Route'
import { type9Route } from './type9Route'
import { type10Route } from './type10Route'
import { type11Route } from './type11Route'
import type { WicketSharedNavState } from './wicketNavTypes'

const routes = Object.entries({
  1: type1Route, 2: type2Route, 3: type3Route, 4: type4Route, 5: type5Route, 6: type6Route,
  7: type7Route, 8: type8Route, 9: type9Route, 10: type10Route, 11: type11Route,
})

describe.each(routes)('additional handles for wicket type %s', (modelId, route) => {
  const state: WicketSharedNavState = {
    modelId,
    fillSide: 0,
    materialFacadeGlob: null,
    materialYardGlob: null,
    isThereLock: 0,
    providesLock: 'manufacturer',
    availableSections: [],
  }

  it('skips the catalog for customer and custom handles', () => {
    const configured = { ...state, additionalPenStreetMode: 'custom', additionalPenYardMode: 'customer' } as const
    expect(route.next('page10', configured)).toBe('page_cover_strip')
    expect(route.prev('page_cover_strip', configured)).toBe('page10')
    expect(route.canNavigate?.('page10', 'page_pen_catalog', configured)).toBe(false)
  })

  it('visits the street catalog before the yard catalog when both are standard', () => {
    const both = { ...state, additionalPenStreetMode: 'standard', additionalPenYardMode: 'standard' } as const
    expect(route.next('page10', both)).toBe('page_pen_catalog')
    expect(route.next('page_pen_catalog', both)).toBe('page_pen_catalog')
    const streetSelected = { ...both, additionalPenStreetMaterialItemId: 7 }
    expect(route.next('page_pen_catalog', streetSelected)).toBe('page_pen_catalog_yard')
    expect(route.prev('page_pen_catalog_yard', streetSelected)).toBe('page_pen_catalog')
  })

  it('requires the catalog for either standard handle and returns to configuration on Back', () => {
    const missing = { ...state, additionalPenStreetMode: 'none', additionalPenYardMode: 'standard' } as const
    expect(route.next('page10', missing)).toBe('page_pen_catalog_yard')
    expect(route.next('page_pen_catalog_yard', missing)).toBe('page_pen_catalog_yard')
    expect(route.prev('page_pen_catalog_yard', missing)).toBe('page10')
    expect(route.canNavigate?.('page10', 'page_cover_strip', missing)).toBe(false)
    expect(route.validations(missing).get('page10')?.valid).toBe(false)

    const selected = { ...missing, additionalPenYardMaterialItemId: 7 }
    expect(route.next('page_pen_catalog_yard', selected)).toBe('page_cover_strip')
    expect(route.prev('page_cover_strip', selected)).toBe('page_pen_catalog_yard')
    expect(route.canNavigate?.('page10', 'page_cover_strip', selected)).toBe(true)
    expect(route.validations(selected).get('page10')?.valid).toBe(true)
    expect(route.menu(selected).filter(item => item.page === 'page10')).toHaveLength(1)
    expect(route.menu(selected).some(item => item.page === 'page_pen_catalog_yard')).toBe(false)
  })
})
