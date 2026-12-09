import { computeWicketBase, type WicketBaseGeometry } from '../wicketBaseGeometry'
import { parseDrawingFillingOrientation } from '../../../../app/fillingOrientations'
import { frameSubtypeCapabilities, resolveFrameSubtype } from '../../frameSubtype'
import { parseOpeningOrientation } from '../../openingOrientation'
import { computeJumperGeometry } from '../jumperGeometry'
import { parseDrawingPipeProfiles, type DrawingPipeSource } from '../pipeProfiles'

export interface Type3DrawingSource extends DrawingPipeSource {
  openingOrientation?: unknown
  widthProyema?: unknown
  heightProyema?: unknown
  clearanceProyema?: unknown
  hasStolby?: unknown
  jumperPlacement?: unknown
  jumperPlacementProblem?: unknown
  postsPresenceProblem?: unknown
  stolbName?: unknown
  shieldType?: unknown
  heightTopPart?: unknown
  heightLowerPart?: unknown
  topNetSpaceFilled?: boolean
  lowerNetSpaceFilled?: boolean
  widthSidePart?: unknown
  yardButtTrimCode?: unknown
  yardButtTrimSide?: unknown
  yardButtTrim?: unknown
  facadeButtTrimCode?: unknown
  facadeButtTrimSide?: unknown
  facadeButtTrim?: unknown
  layingFacadeCode?: unknown
  layingYardCode?: unknown
  yardTrimCode?: unknown
  numberOfSticksYard?: unknown
  gapYardMm?: unknown
  thicknessYard?: unknown
  numberOfSticks?: unknown
  gapName?: unknown
  thicknessFacade?: unknown
  raspolozheniyePolotna?: unknown
  peremichkaPolozheniyeName?: unknown
  peremichkaSortamentName?: unknown
  colorShieldHex?: unknown
  colorFacadeHex?: unknown
  colorFacadeImage?: unknown
  colorYardHex?: unknown
  colorYardImage?: unknown
  fillSide?: unknown
  lowerGrilleNetImage?: unknown
  upperGrilleNetImage?: unknown
}

export interface Type3Rect { x: number; y: number; width: number; height: number }
interface VisibleRect extends Type3Rect { visible: boolean }

export interface Type3Geometry {
  base: WicketBaseGeometry
  drawing: { width: number; height: number }
  opening: Type3Rect
  gate: Type3Rect
  posts: { visible: boolean; left: Type3Rect; right: Type3Rect }
  hinges: Type3Rect[]
  strip: Type3Rect[]
  frame: Type3Rect[]
  innerVertical: Type3Rect[]
  innerHorizontal: Type3Rect[]
  lockRail: Type3Rect
  fillArea: Type3Rect
  facadePickets: Type3Rect[]
  yardPickets: Type3Rect[]
  yardEdgeTrimWidth: number | null
  yardTrimAvailable: boolean
  rails: { lower: VisibleRect; upper: VisibleRect; vertical: VisibleRect }
  lowerNetArea: VisibleRect
  lowerNetImage: string
  upperNetArea: VisibleRect
  upperNetImage: string
  extraRail: VisibleRect & { placement: 'above' | 'behind' }
  frameColor: string
  facade: { color: string; image: string }
  yard: { color: string; image: string; visible: boolean }
}

function numberValue(value: unknown, fallback: number, min = 0, max = 10000): number {
  const parsed = value === null || (typeof value === 'string' && value.trim() === '')
    ? Number.NaN
    : Number(value)
  return Math.min(max, Math.max(min, Number.isFinite(parsed) ? parsed : fallback))
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function rect(x: number, y: number, width: number, height: number): Type3Rect {
  return { x, y, width: Math.max(0, width), height: Math.max(0, height) }
}

export function buildType3Geometry(source: Type3DrawingSource): Type3Geometry {
  const fillingOrientation = parseDrawingFillingOrientation(source.raspolozheniyePolotna)
  const width = numberValue(source.widthProyema, 1000, 400, 5000)
  const height = numberValue(source.heightProyema, 2000, 600, 5000)
  const clearance = numberValue(source.clearanceProyema, 50, 0, 500)
  const jumper = parseDrawingPipeProfiles(source, 50)
  const postsVisible = jumper.hasPosts
  const postSize = jumper.postWidth
  const extraRailSize = jumper.placement === 'above' ? jumper.overheadJumperHeight : jumper.jumperFaceSize
  const verticalGeometry = computeJumperGeometry({
    openingHeight: height,
    bottomClearance: clearance,
    hasPosts: postsVisible,
    jumperPlacement: jumper.placement,
    jumperHeight: extraRailSize,
  })
  const orientation = source.openingOrientation == null ? null : parseOpeningOrientation(source.openingOrientation)
  const rail = 50
  const base = computeWicketBase({ profileSize: rail, openingWidth: width, vertical: verticalGeometry, hasPosts: postsVisible, postWidth: postSize, orientation })
  const { gate, hinges, strip } = base
  const inner = 20
  const fillArea = rect(gate.x + rail, gate.y + rail, gate.width - rail * 2, gate.height - rail * 2)
  resolveFrameSubtype(source.shieldType)
  const capabilities = frameSubtypeCapabilities(source.shieldType)
  const lowerVisible = capabilities.lower
  const upperVisible = capabilities.top
  const verticalVisible = capabilities.side
  const lowerSize = numberValue(source.heightLowerPart, 0, 0, fillArea.height)
  const upperSize = numberValue(source.heightTopPart, 0, 0, fillArea.height)
  // Match WicketManufacturingClearance::netAreaSize used for the horizontal fence span.
  const lowerHeight = Math.min(fillArea.height, lowerSize + (source.lowerNetSpaceFilled && lowerSize > 0 ? 1 : 0))
  const upperHeight = Math.min(fillArea.height, upperSize + (source.topNetSpaceFilled && upperSize > 0 ? 1 : 0))
  const upperSectionHeight = upperVisible && !lowerVisible
    ? Math.min(upperHeight, Math.max(0, fillArea.height - rail - inner))
    : upperHeight
  const sideWidth = numberValue(source.widthSidePart, 0, 0, fillArea.width)
  const lower = { ...rect(fillArea.x, fillArea.y + fillArea.height - lowerHeight - rail, fillArea.width, rail), visible: lowerVisible }
  const upper = { ...rect(fillArea.x, fillArea.y + upperSectionHeight, fillArea.width, rail), visible: upperVisible }
  const upperNetArea = {
    ...rect(fillArea.x, fillArea.y, fillArea.width, upper.y - fillArea.y),
    visible: upperVisible && upperSectionHeight > 0,
  }
  const vertical = { ...rect(fillArea.x + sideWidth, fillArea.y, rail, fillArea.height), visible: verticalVisible }
  const activeFill = rect(
    verticalVisible ? vertical.x + rail : fillArea.x,
    upperVisible ? upper.y + rail : fillArea.y,
    fillArea.width - (verticalVisible ? sideWidth + rail : 0),
    fillArea.height - (upperVisible ? upperSectionHeight + rail : 0) - (lowerVisible ? lowerHeight + rail : 0),
  )
  const count = Math.round(numberValue(source.numberOfSticks, 0, 0, 200))
  const horizontal = fillingOrientation === 'horizontal'
  const picketWidth = numberValue(source.thicknessFacade, 100, 10, 500)
  const span = horizontal ? activeFill.height : activeFill.width
  function pickets(picketCount: number, widthMm: number, gapMm: number, explicit: boolean): Type3Rect[] {
    const visibleWidth = Math.min(widthMm, picketCount > 0 ? span / picketCount : widthMm)
    const remaining = Math.max(0, span - picketCount * visibleWidth)
    const actualGap = explicit ? Math.min(gapMm, picketCount > 1 ? remaining / (picketCount - 1) : 0)
      : picketCount > 1 ? remaining / (picketCount - 1) : 0
    const offset = explicit ? Math.max(0, (span - picketCount * visibleWidth - Math.max(0, picketCount - 1) * actualGap) / 2) : 0
    return Array.from({ length: picketCount }, (_, index) => horizontal
      ? rect(activeFill.x, activeFill.y + offset + index * (visibleWidth + actualGap), activeFill.width, visibleWidth)
      : rect(activeFill.x + offset + index * (visibleWidth + actualGap), activeFill.y, visibleWidth, activeFill.height))
  }
  function withEndClearance(picket: Type3Rect): Type3Rect {
    return horizontal
      ? rect(picket.x + 5, picket.y, picket.width - 10, picket.height)
      : rect(picket.x, picket.y + 5, picket.width, picket.height - 10)
  }
  const facadeGap = numberValue(source.gapName, 0)
  const explicitFacadeGap = source.layingFacadeCode === 'butt' || source.layingFacadeCode === 'gap'
    || (source.layingFacadeCode == null && facadeGap > 0)
  function buttPickets(widthMm: number, code: unknown, side: unknown, metadata: unknown): Type3Rect[] {
    if (!metadata || typeof metadata !== 'object') return []
    const trim = metadata as Record<string, unknown>
    const quantity = Number(trim.quantity), edge = Number(trim.widthMm)
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 200 || trim.mode !== code) return []
    const widths = Array<number>(quantity).fill(widthMm)
    if (trim.mode === 'both') {
      if (quantity < 2 || !Number.isFinite(edge) || edge <= 0 || edge >= widthMm) return []
      widths[0] = widths[quantity - 1] = edge
    } else if (trim.mode === 'single') {
      if (!Number.isFinite(edge) || edge <= 0 || edge >= widthMm) return []
      let leading: boolean
      if (horizontal) {
        if (side !== 'top' && side !== 'bottom') return []
        leading = side === 'top'
      } else {
        if ((side !== 'hinge' && side !== 'lock') || !orientation) return []
        leading = side === 'hinge' ? orientation.hingeSide === 'left' : orientation.hingeSide === 'right'
      }
      widths[leading ? 0 : quantity - 1] = edge
    } else if (trim.mode !== 'none') return []
    if (Math.abs(widths.reduce((sum, value) => sum + value, 0) - span) > 0.01) return []
    let offset = 0
    return widths.map(width => {
      const piece = horizontal ? rect(activeFill.x, activeFill.y + offset, activeFill.width, width)
        : rect(activeFill.x + offset, activeFill.y, width, activeFill.height)
      offset += width
      return piece
    })
  }
  const facadePickets = source.layingFacadeCode === 'butt' && source.facadeButtTrimCode != null
    ? buttPickets(picketWidth, source.facadeButtTrimCode, source.facadeButtTrimSide, source.facadeButtTrim) : pickets(count, picketWidth, facadeGap, explicitFacadeGap)
  const yardWidth = numberValue(source.thicknessYard, picketWidth, 10, 500)
  const yardGap = source.layingYardCode == null ? facadeGap : numberValue(source.gapYardMm, 0)
  const sharedPositiveGap = facadeGap > 0
    && (source.layingFacadeCode == null || source.layingFacadeCode === 'gap')
    && yardGap === facadeGap && yardWidth === picketWidth
    && (source.layingYardCode == null || source.layingYardCode === 'gap')
  // Midpoints of adjacent facade starts put each yard center exactly in a facade gap.
  // Derive the count from the facade so stale saved yard counts cannot add edge pickets.
  let yardPickets = yardGap === 0 && source.layingYardCode === 'butt' && source.yardButtTrimCode != null
    ? buttPickets(yardWidth, source.yardButtTrimCode, source.yardButtTrimSide, source.yardButtTrim)
    : sharedPositiveGap
    ? facadePickets.slice(0, -1).map((picket, index) => horizontal
      ? { ...picket, y: (picket.y + facadePickets[index + 1]!.y) / 2 }
      : { ...picket, x: (picket.x + facadePickets[index + 1]!.x) / 2 })
    : source.layingYardCode === 'butt' || source.layingYardCode === 'gap'
      ? pickets(Math.round(numberValue(source.numberOfSticksYard, 0, 0, 200)), yardWidth, yardGap, true)
      : facadePickets
  const axis = horizontal ? 'y' : 'x'
  const firstYard = yardPickets[0]
  const yardEdgeTrimWidth = source.fillSide === 2 && sharedPositiveGap && firstYard
    ? firstYard[axis] - activeFill[axis] - yardGap
    : null
  const yardTrimAvailable = yardEdgeTrimWidth !== null && yardEdgeTrimWidth > 0 && yardEdgeTrimWidth <= yardWidth
  if (source.yardTrimCode === 'edge' && yardTrimAvailable) {
    const edge = yardEdgeTrimWidth!
    const first = horizontal
      ? rect(activeFill.x, activeFill.y, activeFill.width, edge)
      : rect(activeFill.x, activeFill.y, edge, activeFill.height)
    const last = horizontal
      ? rect(activeFill.x, activeFill.y + activeFill.height - edge, activeFill.width, edge)
      : rect(activeFill.x + activeFill.width - edge, activeFill.y, edge, activeFill.height)
    yardPickets = [first, ...yardPickets, last]
  }



  return {
    base,
    drawing: { width, height },
    opening: rect(0, 0, width, height),
    gate,
    hinges,
    strip,
    posts: base.posts,
    frame: [
      rect(gate.x, gate.y, gate.width, rail),
      rect(gate.x, gate.y + gate.height - rail, gate.width, rail),
      rect(gate.x, gate.y, rail, gate.height),
      rect(gate.x + gate.width - rail, gate.y, rail, gate.height),
    ],
    innerVertical: horizontal ? [
      rect(activeFill.x, activeFill.y, 20, activeFill.height),
      rect(activeFill.x + activeFill.width - 20, activeFill.y, 20, activeFill.height),
    ] : [],
    innerHorizontal: horizontal ? [] : [
      rect(activeFill.x, activeFill.y, activeFill.width, 40),
      rect(activeFill.x, activeFill.y + activeFill.height - 40, activeFill.width, 40),
    ],
    lockRail: rect(activeFill.x + (horizontal ? 20 : 0), activeFill.y + Math.floor((activeFill.height - 40) / 2), Math.max(0, activeFill.width - (horizontal ? 41 : 1)), 40),
    fillArea: activeFill,
    facadePickets: facadePickets.map(withEndClearance),
    yardPickets: source.fillSide === 2 ? yardPickets.map(withEndClearance) : [],
    yardEdgeTrimWidth,
    yardTrimAvailable,
    rails: { lower, upper, vertical },
    lowerNetArea: {
      ...rect(fillArea.x, lower.y + rail, fillArea.width, lowerHeight),
      visible: lowerVisible && lowerHeight > 0,
    },
    lowerNetImage: lowerVisible ? text(source.lowerGrilleNetImage) : '',
    upperNetArea,
    upperNetImage: upperVisible ? text(source.upperGrilleNetImage) : '',
    extraRail: {
      ...rect(0, verticalGeometry.railY, width, extraRailSize),
      visible: verticalGeometry.visible,
      placement: verticalGeometry.placement,
    },
    frameColor: text(source.colorShieldHex) || '#66686c',
    facade: { color: text(source.colorFacadeHex) || '#8b7355', image: text(source.colorFacadeImage) },
    yard: {
      color: text(source.colorYardHex) || '#6f604f',
      image: text(source.colorYardImage),
      visible: source.fillSide === 2,
    },
  }
}
