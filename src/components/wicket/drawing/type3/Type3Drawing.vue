<script lang="ts">
let instanceCounter = 0
const SCHEMATIC_FRAME_COLOR = '#d1d5db'
const SCHEMATIC_FILL_COLOR = '#bfdbfe'
</script>

<script setup lang="ts">
import WicketBaseDrawing from '../WicketBaseDrawing.vue'
import { computed, ref, watch } from 'vue'
import { imageDimensions, isVerticalReliefStrip } from '../fillings/reliefLayout'

import { useCalculation } from '../../../../composables/useCalculation'
import { resolveJumperPresentation } from '../jumperGeometry'
import { buildType3Geometry } from './type3Geometry'
import { useDrawingGeometry } from '../useDrawingGeometry'

const calc = useCalculation()
const instanceId = instanceCounter++
const showFill = ref(true)
const colorMode = ref<'realistic' | 'schematic'>('realistic')
const viewSide = ref<'street' | 'yard'>('street')
const facadePatternId = `type3-facade-${instanceId}`
const yardPatternId = `type3-yard-${instanceId}`
const netPositions = ['upper', 'lower'] as const

const { geometry, error: drawingError } = useDrawingGeometry(() => buildType3Geometry({
  openingOrientation: calc.openingOrientation.value,
  widthProyema: calc.widthProyema.value,
  heightProyema: calc.heightProyema.value,
  clearanceProyema: calc.clearanceProyema.value,
  hasStolby: calc.hasStolby.value,
  postProfile: calc.postProfile.value,
  postProfileProblem: calc.postProfileProblem.value,
  jumperProfile: calc.jumperProfile.value,
  jumperProfileProblem: calc.jumperProfileProblem.value,
  shieldType: calc.shieldType.value,
  heightTopPart: calc.heightTopPart.value,
  heightLowerPart: calc.heightLowerPart.value,
  topNetSpaceFilled: calc.netWidthProviderTop.value !== '',
  lowerNetSpaceFilled: calc.netWidthProviderLower.value !== '',
  widthSidePart: calc.widthSidePart.value,
  numberOfSticks: calc.fillSide.value === 0 ? 0 : calc.numberOfSticks.value,
  gapName: calc.gapName.value,
  layingFacadeCode: calc.layingFacadeCode.value,
  yardButtTrimCode: calc.yardButtTrimCode?.value,
  yardButtTrimSide: calc.yardButtTrimSide?.value,
  yardButtTrim: calc.yardButtTrim?.value,
  facadeButtTrimCode: calc.facadeButtTrimCode?.value,
  facadeButtTrimSide: calc.facadeButtTrimSide?.value,
  facadeButtTrim: calc.facadeButtTrim?.value,
  layingYardCode: calc.layingYardCode.value,
  yardTrimCode: calc.yardTrimCode.value,
  numberOfSticksYard: calc.numberOfSticksYard.value,
  gapYardMm: calc.gapYardMm.value,
  thicknessYard: calc.thicknessYard.value,
  thicknessFacade: calc.thicknessFacade.value,
  raspolozheniyePolotna: calc.fillSide.value === 0 && !calc.raspolozheniyePolotna.value ? undefined : calc.raspolozheniyePolotna.value,
  jumperPlacement: calc.jumperPlacement.value,
  jumperPlacementProblem: calc.jumperPlacementProblem.value,
  postsPresenceProblem: calc.postsPresenceProblem.value,
  colorShieldHex: calc.colorShieldHex.value,
  colorFacadeHex: calc.colorFacadeHex.value,
  colorFacadeImage: calc.colorFacadeImage.value,
  colorYardHex: calc.colorYardHex.value,
  colorYardImage: calc.colorYardImage.value,
  fillSide: calc.fillSide.value,
  lowerGrilleNetImage: calc.lowerGrilleNetImage.value,
  upperGrilleNetImage: calc.upperGrilleNetImage.value,
}))

const netImageRatios = ref({ upper: 1, lower: 1 })
const netLayers = computed(() => drawingError.value ? [] : netPositions.flatMap(position => {
  const area = geometry.value[`${position}NetArea`]
  const image = geometry.value[`${position}NetImage`]
  if (!area.visible || !image) return []
  return [{
    position, area, image,
    patternId: `type3-${position}-net-pattern-${instanceId}`,
    tileWidth: Math.max(1, area.height * netImageRatios.value[position]),
  }]
}))
for (const position of netPositions) {
  watch(
    () => drawingError.value ? '' : geometry.value[`${position}NetImage`],
    (url, _, onCleanup) => {
      netImageRatios.value[position] = 1
      if (!url || typeof window === 'undefined') return
      const image = new window.Image()
      onCleanup(() => { image.onload = null })
      image.onload = () => {
        if (image.naturalHeight > 0) netImageRatios.value[position] = image.naturalWidth / image.naturalHeight
      }
      image.src = url
    },
    { immediate: true },
  )
}

const viewedFill = computed(() => viewSide.value === 'yard' && geometry.value.yard.visible
  ? geometry.value.yard
  : geometry.value.facade)
const invalidFacadeButt = computed(() => calc.layingFacadeCode.value === 'butt'
  && calc.facadeButtTrimCode?.value != null && geometry.value.facadePickets.length === 0)
const invalidYardButt = computed(() => calc.fillSide.value === 2 && calc.layingYardCode.value === 'butt'
  && calc.yardButtTrimCode?.value != null && geometry.value.yardPickets.length === 0)
const facadeReady = computed(() => !invalidFacadeButt.value
  && (calc.fillingFacadeReady?.value ?? !calc.fillingNeedsRecalculation?.value))
const yardReady = computed(() => !invalidYardButt.value
  && (calc.fillingYardReady?.value ?? !calc.fillingNeedsRecalculation?.value))
const viewedPickets = computed(() => {
  if (calc.fillSide.value === 0 || !showFill.value) return []
  if (viewSide.value === 'yard') {
    return yardReady.value && geometry.value.yard.visible ? geometry.value.yardPickets : []
  }
  return facadeReady.value ? geometry.value.facadePickets : []
})
const oppositePickets = computed(() => {
  if (calc.fillSide.value !== 2 || !showFill.value) return []
  return viewSide.value === 'street'
    ? (yardReady.value ? geometry.value.yardPickets : [])
    : (facadeReady.value ? geometry.value.facadePickets : [])
})
const oppositeFill = computed(() => viewSide.value === 'street' ? geometry.value.yard : geometry.value.facade)
const oppositePatternId = computed(() => viewSide.value === 'street' ? yardPatternId : facadePatternId)
const realisticColors = computed(() => colorMode.value === 'realistic')
const facadeProfileImage = computed(() => calc.reliefFacadeImage.value)
const yardProfileImage = computed(() => calc.reliefYardImage.value)
const viewedProfileImage = computed(() => viewSide.value === 'yard' ? yardProfileImage.value : facadeProfileImage.value)
const oppositeProfileImage = computed(() => viewSide.value === 'street' ? yardProfileImage.value : facadeProfileImage.value)
const verticalProfileStrips = ref<Record<string, boolean>>({})
watch(() => [facadeProfileImage.value, yardProfileImage.value], async (sources, _, cleanup) => {
  const controller = new AbortController()
  cleanup(() => controller.abort())
  await Promise.all([...new Set(sources.filter(Boolean))].map(async source => {
    const dimensions = await imageDimensions(source, controller.signal)
    if (!controller.signal.aborted) verticalProfileStrips.value[source] = dimensions != null && isVerticalReliefStrip(dimensions)
  }))
}, { immediate: true })
function stripViewport(picket: { x: number; y: number; width: number; height: number }, opposite: boolean) {
  const { transform: _, ...rect } = profileImageRect(picket, opposite)
  return rect
}
function profileClipId(opposite: boolean, index: number): string {
  return `type3-profile-clip-${instanceId}-${opposite ? 'far' : 'near'}-${index}`
}
function profilePlacement(picket: { x: number; y: number; width: number; height: number }, opposite: boolean) {
  const horizontal = calc.raspolozheniyePolotna.value === 'horizontal'
  const yard = (viewSide.value === 'yard') !== opposite
  const fullWidth = Number(yard ? calc.thicknessYard.value : calc.thicknessFacade.value)
  const size = horizontal ? picket.height : picket.width
  const width = Math.max(size, Number.isFinite(fullWidth) ? fullWidth : size)
  const area = geometry.value.fillArea
  const leading = horizontal ? picket.y < area.y + area.height / 2 : picket.x < area.x + area.width / 2
  return { horizontal, width, offset: leading ? width - size : 0 }
}
function profileImageRect(picket: { x: number; y: number; width: number; height: number }, opposite = false) {
  const { horizontal, width, offset } = profilePlacement(picket, opposite)
  return horizontal
    ? { x: 0, y: 0, width, height: picket.width, transform: `translate(${picket.x + picket.width} ${picket.y - offset}) rotate(90)` }
    : { ...picket, x: picket.x - offset, width }
}
function profileClipRect(picket: { x: number; y: number; width: number; height: number }, opposite: boolean) {
  const { horizontal, offset } = profilePlacement(picket, opposite)
  return horizontal ? { x: offset, y: 0, width: picket.height, height: picket.width } : picket
}

const edgeMaskRatios = ref<Record<string, number>>({})
function edgeMaskUrl(opposite: boolean): string | null {
  const yard = (viewSide.value === 'yard') !== opposite
  const id = yard ? calc.fenceEdgeYardId.value : calc.fenceEdgeFacadeId.value
  const option = calc.fenceEdgeOptions.value.find(edge => Number(edge.id) === Number(id))
  if (!option || Number(calc.raspolozheniyePolotna.value === 'horizontal' ? option.isHorizontal : option.isVertical) !== 1) return null
  return option.maskFile
}
watch(() => [edgeMaskUrl(false), edgeMaskUrl(true)], urls => {
  if (typeof window === 'undefined') return
  for (const url of new Set(urls)) {
    if (!url || edgeMaskRatios.value[url]) continue
    const image = new window.Image()
    image.onload = () => {
      if (image.naturalWidth > 0 && image.naturalHeight > 0) edgeMaskRatios.value[url] = image.naturalHeight / image.naturalWidth
    }
    image.src = url
  }
}, { immediate: true })
function edgeMaskId(opposite: boolean): string {
  return `type3-edge-mask-${instanceId}-${opposite ? 'far' : 'near'}`
}
function capGeometry(picket: { x: number; y: number; width: number; height: number }, opposite: boolean) {
  const { horizontal, width, offset } = profilePlacement(picket, opposite)
  const length = horizontal ? picket.width : picket.height
  const cap = Math.min(length, width * (edgeMaskRatios.value[edgeMaskUrl(opposite) ?? ''] ?? 40 / 130))
  return { horizontal, width, offset, length, cap }
}
function capImageRect(picket: { x: number; y: number; width: number; height: number }, opposite: boolean) {
  const { horizontal, width, offset, cap } = capGeometry(picket, opposite)
  return horizontal
    ? { x: 0, y: 0, width, height: cap, transform: `translate(${picket.x} ${picket.y + width - offset}) rotate(-90)` }
    : { x: picket.x - offset, y: picket.y, width, height: cap }
}
function capBodyRect(picket: { x: number; y: number; width: number; height: number }, opposite: boolean) {
  const { horizontal, cap } = capGeometry(picket, opposite)
  // Overlap the opaque foot of the cap to avoid a subpixel alpha seam.
  const bodyStart = Math.max(0, cap - Math.min(4, cap / 4))
  return horizontal
    ? { x: picket.x + bodyStart, y: picket.y, width: Math.max(0, picket.width - bodyStart), height: picket.height }
    : { x: picket.x, y: picket.y + bodyStart, width: picket.width, height: Math.max(0, picket.height - bodyStart) }
}

const displayedFrameColor = computed(() => realisticColors.value
  ? geometry.value.frameColor
  : SCHEMATIC_FRAME_COLOR)
const activePatternId = computed(() => viewSide.value === 'yard' ? yardPatternId : facadePatternId)
const picketFill = computed(() => !realisticColors.value
  ? SCHEMATIC_FILL_COLOR
  : viewedFill.value.image
  ? `url(#${activePatternId.value})`
  : viewedFill.value.color)
const oppositePicketFill = computed(() => !realisticColors.value
  ? SCHEMATIC_FILL_COLOR
  : oppositeFill.value.image ? `url(#${oppositePatternId.value})` : oppositeFill.value.color)
const materialPatterns = computed(() => !realisticColors.value ? [] : [
  ...(viewedPickets.value.length ? [{ id: activePatternId.value, image: viewedFill.value.image }] : []),
  ...(oppositePickets.value.length ? [{ id: oppositePatternId.value, image: oppositeFill.value.image }] : []),
].filter(pattern => pattern.image))
const viewBox = computed(() => {
  const { drawing, hinges } = geometry.value
  const padding = Math.max(0, ...hinges.map(part => Math.max(-part.x, part.x + part.width - drawing.width)))
  return `${-padding} 0 ${drawing.width + 2 * padding} ${drawing.height}`
})
const viewTransform = computed(() => viewSide.value === 'yard'
  ? `translate(${geometry.value.drawing.width} 0) scale(-1 1)`
  : undefined)
const jumperPresentation = computed(() => resolveJumperPresentation(
  geometry.value.extraRail.placement,
  viewSide.value,
))
</script>

<template>
  <div class="flex flex-col gap-3" data-testid="type3-drawing">
    <p v-if="drawingError" role="alert">{{ drawingError }}</p>
    <svg
      v-if="!drawingError"
      data-testid="type3-drawing-svg"
      class="block h-auto max-h-[650px] w-full"
      :viewBox="viewBox"
      preserveAspectRatio="xMidYMid meet"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="Чертёж калитки типа 3"
      role="img"
    >
      <defs>
        <template v-for="opposite in [false, true]" :key="String(opposite)">
          <mask v-if="edgeMaskUrl(opposite)" :id="edgeMaskId(opposite)" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse" :x="geometry.fillArea.x" :y="geometry.fillArea.y" :width="geometry.fillArea.width" :height="geometry.fillArea.height" style="mask-type:alpha">
            <g v-for="(picket, index) in (opposite ? oppositePickets : viewedPickets)" :key="index">
              <defs><clipPath :id="`${edgeMaskId(opposite)}-${index}`" clipPathUnits="userSpaceOnUse"><rect v-bind="picket" /></clipPath></defs>
              <g :clip-path="`url(#${edgeMaskId(opposite)}-${index})`">
                <image :href="edgeMaskUrl(opposite)!" v-bind="capImageRect(picket, opposite)" preserveAspectRatio="none" />
                <rect v-bind="capBodyRect(picket, opposite)" fill="white" />
              </g>
            </g>
          </mask>
        </template>
      </defs>
      <defs v-if="materialPatterns.length">
        <pattern v-for="pattern in materialPatterns" :key="pattern.id" :id="pattern.id" patternUnits="objectBoundingBox" width="1" height="1">
          <image :href="pattern.image" width="1" height="1" preserveAspectRatio="xMidYMid slice" />
        </pattern>
      </defs>

      <defs v-if="netLayers.length">
        <pattern v-for="net in netLayers" :key="net.position"
          :id="net.patternId" patternUnits="userSpaceOnUse" :x="net.area.x" :y="net.area.y"
          :width="net.tileWidth" :height="net.area.height">
          <image :data-testid="`type3-${net.position}-net-image`" :href="net.image"
            x="0" y="0" :width="net.tileWidth" :height="net.area.height" preserveAspectRatio="xMidYMid meet" />
        </pattern>
      </defs>

      <g data-testid="type3-drawing-view" :transform="viewTransform">
      <rect v-bind="geometry.opening" fill="none" stroke="#d9dde5" stroke-dasharray="12 8" />
      <rect
        v-if="geometry.extraRail.visible && jumperPresentation.layer === 'background'"
        data-testid="type3-jumper-background"
        :x="geometry.extraRail.x"
        :y="geometry.extraRail.y"
        :width="geometry.extraRail.width"
        :height="geometry.extraRail.height"
        fill="none"
        stroke="#20242a"
        stroke-width="1"
        :stroke-dasharray="jumperPresentation.dashed ? '12 8' : undefined"
      />
      <WicketBaseDrawing :geometry="geometry.base" :orientation="calc.openingOrientation.value" :yard="viewSide === 'yard'" :color="displayedFrameColor" test-prefix="type3">
      <template #background>
      <g v-if="oppositePickets.length" data-testid="type3-opposite-pickets" :mask="edgeMaskUrl(true) ? `url(#${edgeMaskId(true)})` : undefined" :fill="oppositePicketFill" stroke="#30343a" stroke-width="0.7">
        <rect v-for="(picket, index) in oppositePickets" :key="`opposite-picket-${index}`" data-testid="type3-opposite-picket" v-bind="picket" />
        <template v-if="realisticColors && oppositeProfileImage">
          <defs><clipPath v-for="(picket, index) in oppositePickets" :id="profileClipId(true, index)" :key="index" clipPathUnits="userSpaceOnUse"><rect v-bind="profileClipRect(picket, true)" /></clipPath></defs>
          <template v-for="(picket, index) in oppositePickets" :key="`relief-${index}`">
            <g v-if="verticalProfileStrips[oppositeProfileImage]" :transform="profileImageRect(picket, true).transform" :clip-path="`url(#${profileClipId(true, index)})`">
              <svg data-testid="type3-relief-strip" v-bind="stripViewport(picket, true)" overflow="hidden">
                <image :href="oppositeProfileImage" :width="profileImageRect(picket, true).height" :height="profileImageRect(picket, true).width" :transform="`translate(0 ${profileImageRect(picket, true).height}) rotate(-90)`" preserveAspectRatio="none" />
              </svg>
            </g>
            <image v-else :key="`opposite-profile-${index}`" v-bind="profileImageRect(picket, true)" :clip-path="`url(#${profileClipId(true, index)})`" :href="oppositeProfileImage" preserveAspectRatio="none" />
          </template>
        </template>
      </g>
      <template v-for="net in netLayers" :key="net.position">
        <rect :data-testid="`type3-${net.position}-net-background`" v-bind="net.area" :fill="displayedFrameColor" />
        <rect :data-testid="`type3-${net.position}-net`" v-bind="net.area" :fill="`url(#${net.patternId})`" />
      </template>
      </template><template #inner>
      <g data-testid="type3-frame" :fill="displayedFrameColor" stroke="#20242a" stroke-width="1">
        <rect v-for="(part, index) in geometry.innerVertical" :key="`detail-4-${index}`" data-testid="type3-detail-4" v-bind="part" />
        <rect v-for="(part, index) in geometry.innerHorizontal" :key="`detail-5-${index}`" data-testid="type3-detail-5" v-bind="part" />
        <rect data-testid="type3-detail-6" v-bind="geometry.lockRail" />
        <rect v-if="geometry.rails.lower.visible" data-testid="type3-lower-rail" v-bind="geometry.rails.lower" />
        <rect v-if="geometry.rails.upper.visible" v-bind="geometry.rails.upper" />
        <rect v-if="geometry.rails.vertical.visible" v-bind="geometry.rails.vertical" />
      </g>
      </template><template #foreground>
      <g data-testid="type3-pickets" :mask="edgeMaskUrl(false) ? `url(#${edgeMaskId(false)})` : undefined" :fill="picketFill" stroke="none">
        <rect
          v-for="(picket, index) in viewedPickets"
          :key="`picket-${index}`"
          data-testid="type3-picket"
          v-bind="picket"
        />
        <template v-if="realisticColors && viewedProfileImage">
          <defs><clipPath v-for="(picket, index) in viewedPickets" :id="profileClipId(false, index)" :key="index" clipPathUnits="userSpaceOnUse"><rect v-bind="profileClipRect(picket, false)" /></clipPath></defs>
          <template v-for="(picket, index) in viewedPickets" :key="`relief-${index}`">
            <g v-if="verticalProfileStrips[viewedProfileImage]" :transform="profileImageRect(picket, false).transform" :clip-path="`url(#${profileClipId(false, index)})`">
              <svg data-testid="type3-relief-strip" v-bind="stripViewport(picket, false)" overflow="hidden">
                <image :href="viewedProfileImage" :width="profileImageRect(picket, false).height" :height="profileImageRect(picket, false).width" :transform="`translate(0 ${profileImageRect(picket, false).height}) rotate(-90)`" preserveAspectRatio="none" />
              </svg>
            </g>
            <image v-else :key="`profile-${index}`" v-bind="profileImageRect(picket)" :clip-path="`url(#${profileClipId(false, index)})`" :href="viewedProfileImage" preserveAspectRatio="none" />
          </template>
        </template>
        <g fill="none" stroke="#30343a" stroke-width="0.7">
          <rect v-for="(picket, index) in viewedPickets" :key="`outline-${index}`"
            data-testid="type3-picket-outline" v-bind="picket" vector-effect="non-scaling-stroke" />
        </g>
      </g>
      </template></WicketBaseDrawing>
      <rect
        v-if="geometry.extraRail.visible && jumperPresentation.layer === 'foreground'"
        data-testid="type3-jumper-foreground"
        :x="geometry.extraRail.x"
        :y="geometry.extraRail.y"
        :width="geometry.extraRail.width"
        :height="geometry.extraRail.height"
        :fill="displayedFrameColor"
        stroke="#20242a"
        stroke-width="1"
      />

      </g>
    </svg>

    <div class="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-(--ui-color-text-secondary)">
      <label class="flex cursor-pointer items-center gap-2">
        <input
          v-model="showFill"
          data-testid="type3-drawing-fill-toggle"
          type="checkbox"
          class="size-4"
        >
        <span>Показывать заполнение</span>
      </label>

      <fieldset class="flex flex-wrap items-center gap-3">
        <legend class="sr-only">Цвета чертежа</legend>
        <span>Цвета:</span>
        <label class="flex cursor-pointer items-center gap-2">
          <input
            v-model="colorMode"
            data-testid="type3-drawing-color-realistic"
            type="radio"
            value="realistic"
            class="size-4"
          >
          <span>Реалистичные</span>
        </label>
        <label class="flex cursor-pointer items-center gap-2">
          <input
            v-model="colorMode"
            data-testid="type3-drawing-color-schematic"
            type="radio"
            value="schematic"
            class="size-4"
          >
          <span>Схематичные</span>
        </label>
      </fieldset>

      <fieldset class="flex flex-wrap items-center gap-3">
        <legend class="sr-only">Сторона просмотра чертежа</legend>
        <span>Вид:</span>
        <label class="flex cursor-pointer items-center gap-2">
          <input
            v-model="viewSide"
            data-testid="type3-drawing-view-street"
            type="radio"
            value="street"
            class="size-4"
          >
          <span>С улицы</span>
        </label>
        <label class="flex cursor-pointer items-center gap-2">
          <input
            v-model="viewSide"
            data-testid="type3-drawing-view-yard"
            type="radio"
            value="yard"
            class="size-4"
          >
          <span>Со двора</span>
        </label>
      </fieldset>
    </div>
  </div>
</template>
