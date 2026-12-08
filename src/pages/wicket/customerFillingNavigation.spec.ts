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

describe.each(routes)('customer-supplied filling for wicket type %s', (modelId, route) => {
  const state: WicketSharedNavState = {
    modelId,
    fillSide: 1,
    materialFacadeGlob: 'profnastil',
    materialYardGlob: null,
    isThereLock: 0,
    providesLock: 'manufacturer',
    providesMaterial: 'customer',
    availableSections: [],
  }

  it.each([1, 2])('skips the material catalog and returns to filling for %s sides', fillSide => {
    const customer = { ...state, fillSide, lamelConcaveSideSelectable: true, fillingNeedsRecalculation: true }
    expect(route.next('page2', customer)).toBe('page_painting')
    expect(route.prev('page_painting', customer)).toBe('page2')
    expect(route.validations(customer).get('page2')?.valid).toBe(true)
    expect(route.canNavigate?.('page2', 'page_painting', customer)).toBe(true)
    expect(route.menu(customer).some(item => item.page === 'page2_lamel_concave_side')).toBe(false)
    const catalogPages = route.sections.flatMap(section => section.pages).filter(page => page.startsWith('page2_'))
    expect(catalogPages.length).toBeGreaterThan(0)
    for (const page of catalogPages) expect(route.canNavigate?.('page2', page, customer)).toBe(false)
  })

  it('still opens the catalog for manufacturer-supplied filling', () => {
    expect(route.next('page2', { ...state, providesMaterial: 'manufacturer', materialFacadeGlob: modelId === '1' ? 'siding' : 'profnastil' }))
      .toMatch(/^page2_/)
  })
})
