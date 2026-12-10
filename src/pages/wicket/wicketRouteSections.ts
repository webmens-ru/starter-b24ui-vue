import { coverStripError } from '../../components/wicket/coverStripState'
import type { WicketRouteSection } from './wicketRoute'
import { isFillingSideCount } from '../../app/fillingSideCounts'
import { isFrameSubtypeCode } from '../../app/frameSubtypes'
import { isGrilleSide } from '../../app/grilleSides'
import { isOptionPresence } from '../../app/optionPresence'
import { hasMissingPenNote, needsStandardPenSelection } from './penNavigationState'
import { hasInvalidFillingOrientation, type WicketSharedNavState } from './wicketNavTypes'

const ok = () => ({ valid: true, errors: [] })
const always = () => true

function section(
  page: string,
  label: string,
  url: string,
  summaryBlockCodes: readonly string[],
  pages = [page],
): WicketRouteSection {
  return {
    menu: { page, label, url },
    pages,
    summaryBlockCodes,
    visible: always,
    validate: ok,
  }
}

export function openingSection(): WicketRouteSection {
  const result = section('page7', 'Проем', 'razmery-proyema', ['opening'])
  result.validate = state => {
    if (!String(state.widthProyema ?? '').trim()) {
      return { valid: false, errors: ['Не указана ширина проёма'] }
    }
    if (!String(state.heightProyema ?? '').trim()) {
      return { valid: false, errors: ['Не указана высота проёма'] }
    }
    return ok()
  }
  return result
}

export function fillingSection(
  pages: string[],
  next: NonNullable<WicketRouteSection['next']>,
  prev: NonNullable<WicketRouteSection['prev']>,
  last: NonNullable<WicketRouteSection['last']>,
): WicketRouteSection {
  const result = section('page2', 'Заполнение', 'fill-side', [
    'fillingOrientation', 'filling', 'fillingFacade', 'fenceLayingFacade', 'fillingYard', 'fenceLayingYard', 'yardFenceTrim', 'fenceLaying',
  ], pages)
  result.next = (from, state) => {
    if (from === 'page2' && hasInvalidFillingOrientation(state)) return 'page2'
    if (state.fillSide === 0) return undefined
    if (!isFillingSideCount(state.fillSide)) return 'page2'
    if (state.providesMaterial === 'customer') return undefined
    return next(from, state)
  }
  result.prev = (from, state) => state.providesMaterial === 'customer' && from !== 'page2' ? 'page2' : prev(from, state)
  result.last = state => state.fillSide !== 0 && state.providesMaterial !== 'customer' && isFillingSideCount(state.fillSide) ? last(state) : 'page2'
  result.validate = state => {
    if (state.providesMaterial !== 'customer' && ['3', '6'].includes(state.modelId) && state.fillingNeedsRecalculation) return { valid: false, errors: ['Требуется пересчёт'] }
    if (!isFillingSideCount(state.fillSide)) return { valid: false, errors: ['Не выбрано количество сторон заполнения'] }
    if (hasInvalidFillingOrientation(state)) return { valid: false, errors: ['Выберите расположение полотна'] }
    if (state.providesMaterial === 'customer') return ok()
    if (state.fillSide === 0) return ok()
    const hasFacade = state.idFacade != null && String(state.idFacade).trim() !== ''
    const needsYard = state.fillSide === 2
    const hasYard = state.idYard != null && String(state.idYard).trim() !== ''
    if (!hasFacade) return { valid: false, errors: ['Не выбран материал фасада'] }
    if (needsYard && !hasYard) return { valid: false, errors: ['Не выбран материал двора'] }
    return ok()
  }
  return result
}

export function fixedFillingSection(
  facadePage: string,
  yardPage?: string,
): WicketRouteSection {
  const pages = ['page2', facadePage, ...(yardPage ? [yardPage] : [])]
  return fillingSection(
    pages,
    (from, state) => {
      if (from === 'page2') return facadePage
      if (from === facadePage && yardPage && state.fillSide === 2) return yardPage
      return undefined
    },
    from => {
      if (from === facadePage) return 'page2'
      if (yardPage && from === yardPage) return facadePage
      return undefined
    },
    state => yardPage && state.fillSide === 2 ? yardPage : facadePage,
  )
}

export function postsSection(): WicketRouteSection {
  return section(
    'page5',
    'Столбы / Вариант открытия / Перемычка',
    'stolb-variant-otkritiya-peremichka-2',
    ['postsOpeningJumper'],
  )
}

export function shieldSection(): WicketRouteSection {
  const result = section('page3', 'Тип щита', 'shield-type', ['frameSubtype'])
  const valid = (state: WicketSharedNavState) => (state.shieldType === undefined || isFrameSubtypeCode(state.shieldType))
    && (state.shieldType !== 'sideNet' || state.grilleLocation === undefined || isGrilleSide(state.grilleLocation))
  result.validate = state => valid(state) ? ok() : { valid: false,
    errors: [isFrameSubtypeCode(state.shieldType) ? 'Выберите расположение решётки' : 'Выберите тип щита'] }
  result.next = (_from, state) => valid(state) ? undefined : 'page3'
  return result
}

export function paintingSection(): WicketRouteSection {
  const result = section('page_painting', 'Окраска', 'painting', ['painting', 'priming'], ['page_painting', 'page_priming'])
  result.next = (from, state) => from === 'page_painting' && state.doesPaintingFrameCode !== 'customer' ? 'page_priming' : undefined
  result.prev = from => from === 'page_priming' ? 'page_painting' : undefined
  result.last = state => state.doesPaintingFrameCode === 'customer' ? 'page_painting' : 'page_priming'
  return result
}

export function lockSection(): WicketRouteSection {
  const result = section('page9', 'Комплект замка', 'is-there-lock', ['lock'], ['page9', 'page_lock_type'])
  result.next = (from, state) => {
    if (!isOptionPresence(state.isThereLock)) return 'page9'
    if (from === 'page9' && state.isThereLock === 1 && state.providesLock !== 'customer') {
      return 'page_lock_type'
    }
    return undefined
  }
  result.prev = from => from === 'page_lock_type' ? 'page9' : undefined
  result.last = state => state.isThereLock === 1 && state.providesLock !== 'customer' ? 'page_lock_type' : 'page9'
  result.validate = state => {
    if (!isOptionPresence(state.isThereLock)) return { valid: false, errors: ['Выберите наличие замка'] }
    if (state.isThereLock !== 1 || state.providesLock === 'customer') return ok()
    return state.lockSetId == null
      ? { valid: false, errors: ['Не выбран тип замка'] }
      : ok()
  }
  return result
}

export function penSection(): WicketRouteSection {
  const result = section('page10', 'Дополнительная ручка', 'pen', ['additionalPen'], ['page10', 'page_pen_catalog', 'page_pen_catalog_yard'])
  result.next = (from, state) => {
    const street = state.additionalPenStreetMode === 'standard'
    const yard = state.additionalPenYardMode === 'standard'
    if (from === 'page10' && street) return 'page_pen_catalog'
    if (from === 'page_pen_catalog' && street && state.additionalPenStreetMaterialItemId == null) return from
    if ((from === 'page10' || from === 'page_pen_catalog') && yard) return 'page_pen_catalog_yard'
    if (from === 'page_pen_catalog_yard' && yard && state.additionalPenYardMaterialItemId == null) return from
    return undefined
  }
  result.prev = (from, state) => {
    if (from === 'page_pen_catalog_yard') return state.additionalPenStreetMode === 'standard' ? 'page_pen_catalog' : 'page10'
    return from === 'page_pen_catalog' ? 'page10' : undefined
  }
  result.last = state => state.additionalPenYardMode === 'standard' ? 'page_pen_catalog_yard'
    : state.additionalPenStreetMode === 'standard' ? 'page_pen_catalog' : 'page10'
  result.validate = state => {
    if (hasMissingPenNote(state)) return { valid: false, errors: ['Заполните примечание к ручке'] }
    return needsStandardPenSelection(state) ? { valid: false, errors: ['Выберите стандартную ручку'] } : ok()
  }
  return result
}

export function coverStripSection(): WicketRouteSection {
  const result = section('page_cover_strip', 'Нащельник', 'cover-strip', ['coverStrips'])
  result.validate = state => { const error = coverStripError(state.coverStripDrafts ?? []); return error ? { valid: false, errors: [error] } : ok() }
  return result
}

export function standardTailSections(): WicketRouteSection[] {
  return [
    paintingSection(),
    lockSection(),
    penSection(),
    coverStripSection(),
    section('page_additional_materials', 'Дополнительные материалы', 'additional-materials', ['price']),
  ]
}
