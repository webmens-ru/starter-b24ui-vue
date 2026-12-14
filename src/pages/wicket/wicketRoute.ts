import type { InjectionKey } from 'vue'
import { hasInvalidFillingOrientation, type WicketSharedNavState } from './wicketNavTypes'
import { hasMissingPenNote, needsStandardPenSelection } from './penNavigationState'

export interface WicketMenuItem {
  url: string
  page: string
  label: string
}

export interface SectionValidation {
  valid: boolean
  errors: string[]
}

type InternalTransition = (
  from: string,
  state: WicketSharedNavState,
) => string | null | undefined

export interface WicketRouteSection {
  menu: WicketMenuItem
  showInMenu?: boolean
  pages: string[]
  summaryBlockCodes?: readonly string[]
  visible: (state: WicketSharedNavState) => boolean
  validate: (state: WicketSharedNavState) => SectionValidation
  next?: InternalTransition
  prev?: InternalTransition
  last?: (state: WicketSharedNavState) => string
}

export interface WicketRouteDefinition {
  canNavigate?: (from: string, to: string, state: WicketSharedNavState) => boolean
  sections: WicketRouteSection[]
  menu: (state: WicketSharedNavState) => WicketMenuItem[]
  validations: (state: WicketSharedNavState) => Map<string, SectionValidation>
  next: (from: string, state: WicketSharedNavState) => string | null
  prev: (from: string, state: WicketSharedNavState) => string | null
}

export const WICKET_ROUTE_KEY: InjectionKey<WicketRouteDefinition> = Symbol('wicket-route')

export function defineWicketRoute(sections: WicketRouteSection[]): WicketRouteDefinition {
  function visibleSections(state: WicketSharedNavState): WicketRouteSection[] {
    return sections.filter(section => section.visible(state))
  }

  function findSectionIndex(
    visible: WicketRouteSection[],
    page: string,
  ): number {
    return visible.findIndex(section => section.pages.includes(page))
  }

  return {
    sections,
    canNavigate: (from, to, state) => {
      if (to === 'page6' || (to === 'page_priming' && state.doesPaintingFrameCode === 'customer')) return false
      const destination = findSectionIndex(sections, to)
      const filling = findSectionIndex(sections, 'page2')
      if (filling >= 0 && from === 'page2' && to !== 'page2' && destination >= filling && hasInvalidFillingOrientation(state)) return false
      const additionalPens = findSectionIndex(sections, 'page_pen_catalog')
      if (additionalPens >= 0) {
        if (to === 'page_pen_catalog' && state.additionalPenStreetMode !== 'standard') return false
        if (to === 'page_pen_catalog_yard' && (state.additionalPenYardMode !== 'standard'
          || (state.additionalPenStreetMode === 'standard' && state.additionalPenStreetMaterialItemId == null))) return false
        if (destination > additionalPens && (needsStandardPenSelection(state) || hasMissingPenNote(state))) return false
      }
      if (state.providesMaterial === 'customer') return !to.startsWith('page2_')
      if (state.modelId !== '3' || !state.fillingNeedsRecalculation) return true
      return destination <= filling
    },
    menu: state => visibleSections(state).filter(section => section.showInMenu !== false).map(section => section.menu),
    validations: state => new Map(
      visibleSections(state).map(section => [section.menu.page, section.validate(state)]),
    ),
    next(from, state) {
      const visible = visibleSections(state)
      const index = findSectionIndex(visible, from)
      if (index < 0) return null
      const internal = visible[index]?.next?.(from, state)
      if (internal !== undefined) return internal
      return visible[index + 1]?.menu.page ?? null
    },
    prev(from, state) {
      const visible = visibleSections(state)
      const index = findSectionIndex(visible, from)
      if (index < 0) return null
      const internal = visible[index]?.prev?.(from, state)
      if (internal !== undefined) return internal
      const previous = visible[index - 1]
      return previous ? (previous.last?.(state) ?? previous.menu.page) : null
    },
  }
}
