import { createPinia, setActivePinia } from 'pinia'
import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it } from 'vitest'
import { useWicketWizardStore } from '../../../../stores/wicket/wicketWizardStore'
import { useWicketFormStore } from '../../../../stores/wicket/wicketFormStore'
import { resolveDrawingComponent } from '../drawingRegistry'
import WicketBaseDrawing from '../WicketBaseDrawing.vue'

describe('type 6 drawing', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    const s = useWicketFormStore()
    s.widthProyema = '1000'; s.heightProyema = '2000'; s.clearanceProyema = '50'
    s.hasStolby = 0; s.postProfile = null; s.jumperPlacement = 'none'; s.jumperProfile = null
    s.openingOrientation = { hingeSide: 'left', opensOutward: true }
    s.fillSide = 1; s.idFacade = 10; s.raspolozheniyePolotna = 'horizontal'
    s.colorFacadeHex = '#123456'; s.colorFacadeReverseHex = '#654321'
  })
  const draw = () => mount(resolveDrawingComponent('6')!)
  it('draws house lamellas and both U-shaped strips', async () => {
    const s = useWicketFormStore()
    s.louverLayoutCode='house'; s.louverLamellaWidth=115; s.louverInstallationStep=90
    s.louverLamellaCount=20; s.louverBottomGap=2; s.louverTopGap=3; s.louverHouseOptionCode='manual_top'
    s.louverMainStripWidth=20; s.louverTopProfileHeight=40
    const w=draw()
    expect(w.find('[data-testid="house-filling"]').exists()).toBe(true)
    expect(w.findAll('[data-testid="house-seam"]')).toHaveLength(20)
    expect(w.findAll('[data-testid="house-strip"]')).toHaveLength(2)
    const before = Number(w.findAll('[data-testid="house-seam"]')[19].attributes('y'))
    s.fillingNeedsRecalculation = true
    s.louverDrawingPreview={count:20,bottom:2,top:13,code:'manual_bottom'}
    await w.vm.$nextTick()
    expect(Number(w.findAll('[data-testid="house-seam"]')[19].attributes('y'))).toBe(before+10)
    expect(s.louverTopGap).toBe(3)
    await w.get('[data-testid="type6-view-yard"]').trigger('click')
    expect(w.findAll('[data-testid="house-strip"]')).toHaveLength(2)
  })
  it('shows the classic overlap and both U-shaped sides in either view', async () => {
    const s = useWicketFormStore()
    s.louverLayoutCode = 'classic'; s.louverLamellaWidth = 115; s.louverInstallationStep = 90
    s.louverTopProfileHeight = 40; s.louverMainStripWidth = 20
    const w = draw()
    expect(w.find('[data-testid="classic-filling"]').exists()).toBe(true)
    expect(w.findAll('[data-testid="classic-seam"]').length).toBeGreaterThan(1)
    expect(w.findAll('[data-testid="classic-strip"]')).toHaveLength(2)
    expect(w.get('[data-testid="classic-top-strip"]').attributes('height')).toBe('40')
    await w.get('[data-testid="type6-view-yard"]').trigger('click')
    expect(w.findAll('[data-testid="classic-strip"]')).toHaveLength(2)
  })
  it('draws main and additional side strips for the corresponding view', async () => {
    const s = useWicketFormStore()
    s.louverLayoutCode = 'planken'; s.louverLamellaWidth = 100; s.louverLamellaCount = 16
    s.louverMainStripWidth = 20; s.louverAdditionalStripWidth = 15
    const w = draw()
    const strips = () => w.findAll('[data-testid="planken-strip"]')
    expect(strips()).toHaveLength(2)
    expect(strips()[0].attributes('width')).toBe('20')
    expect(strips()[0].attributes('data-role')).toBe('main')
    expect(strips()[0].attributes('fill')).toBe('#123456')
    expect(w.html().indexOf('planken-strip')).toBeGreaterThan(w.html().indexOf('planken-filling'))
    await w.get('[data-testid="type6-view-yard"]').trigger('click')
    expect(strips()[0].attributes('width')).toBe('15')
    expect(strips()[0].attributes('data-role')).toBe('additional')
    const surfaces = w.findAll('[data-testid="planken-filling"] [data-testid="filling-surface"]')
    expect(Number(strips()[0].attributes('height'))).toBeGreaterThan(Number(surfaces[15].attributes('y')) - Number(surfaces[0].attributes('y')))
  })
  it('draws separate planken surfaces and updates offsets, count and yard color', async () => {
    const s = useWicketFormStore()
    s.louverLayoutCode = 'planken'; s.louverLamellaWidth = 100
    s.louverBottomGap = 2; s.louverTopGap = 0; s.louverLamellaCount = 16
    const w = draw()
    const surfaces = () => w.findAll('[data-testid="planken-filling"] [data-testid="filling-surface"]')
    expect(surfaces()).toHaveLength(16)
    const first = surfaces()[0], second = surfaces()[1]
    expect(first.attributes('fill')).toBe('#123456')
    expect(Number(second.attributes('y')) - Number(first.attributes('y'))).toBeGreaterThan(100)
    const before = Number(first.attributes('y'))
    s.louverTopGap = 10; s.louverBottomGap = 8; s.louverLamellaCount = 15
    await w.vm.$nextTick()
    expect(surfaces()).toHaveLength(15)
    expect(Number(surfaces()[0].attributes('y'))).toBe(before + 10)
    await w.get('[data-testid="type6-view-yard"]').trigger('click')
    expect(surfaces()[0].attributes('fill')).toBe('#654321')
    await w.get('[data-testid="type6-color-schematic"]').trigger('click')
    expect(surfaces()[0].attributes('fill')).toBe('#bfdbfe')
    await w.get('[data-testid="type6-show-fill"]').trigger('click')
    expect(surfaces()).toHaveLength(0)
  })
  it('clips the texture separately and gives every lamella a unique id', () => {
    const s = useWicketFormStore()
    s.louverLayoutCode = 'planken'; s.louverLamellaWidth = 100; s.louverLamellaCount = 16
    s.colorFacadeImage = '/texture.png'
    const w = draw()
    const clips = w.findAll('[data-testid="planken-filling"] clipPath').map(p => p.attributes('id'))
    expect(clips).toHaveLength(16)
    expect(new Set(clips).size).toBe(16)
    expect(w.findAll('[data-testid="filling-texture"]')).toHaveLength(16)
  })
  it('keeps the frame and new mesh visible while the saved house layout needs recalculation', async () => {
    useWicketWizardStore().modelId = '6'
    const s = useWicketFormStore()
    s.louverLayoutCode = 'house'; s.louverLamellaWidth = 115; s.louverInstallationStep = 90
    s.louverLamellaCount = 20; s.louverBottomGap = 2; s.louverTopGap = 3; s.louverHouseOptionCode = 'manual_top'
    const w = draw()
    expect(w.findAll('[data-testid="house-seam"]')).toHaveLength(20)

    s.markFillingForRecalculation()
    s.shieldType = 'upperAndLowerNet'
    s.heightTopPart = '300'; s.heightLowerPart = '300'
    s.upperGrilleNetImage = '/upper-mesh.png'; s.lowerGrilleNetImage = '/lower-mesh.png'
    await w.vm.$nextTick()

    expect(w.find('[data-testid="type6-outer-frame"]').exists()).toBe(true)
    expect(w.findAll('[data-testid="type6-net"] image').map(image => image.attributes('href')))
      .toEqual(expect.arrayContaining(['/upper-mesh.png', '/lower-mesh.png']))
    expect(w.find('[data-testid="house-filling"]').exists()).toBe(false)
    expect(w.find('[role="alert"]').exists()).toBe(false)
    expect(s.idFacade).toBe(10)

    s.louverLamellaCount = 12
    s.fillingNeedsRecalculation = false
    await w.vm.$nextTick()
    expect(w.findAll('[data-testid="house-seam"]')).toHaveLength(12)
  })
  it('rejects a planken layout that no longer fits', () => {
    const s = useWicketFormStore()
    s.louverLayoutCode = 'planken'; s.louverLamellaWidth = 100; s.louverLamellaCount = 25
    const w = draw()
    expect(w.find('[role="alert"]').exists()).toBe(true)
    expect(w.find('[data-testid="type6-outer-frame"]').exists()).toBe(true)
    expect(w.find('[data-testid="planken-filling"]').exists()).toBe(false)
  })
  it.each([[700, 1500], [1000, 2000]])('draws only the common 60 mm frame at %s×%s with 5 mm filling clearance', (width, height) => {
    const s = useWicketFormStore(); s.widthProyema = String(width); s.heightProyema = String(height)
    const w = draw()
    expect(w.find('[data-testid="type6-drawing-svg"]').exists()).toBe(true)
    const base = w.getComponent(WicketBaseDrawing).props('geometry')
    expect(base.outerFrame.left.width).toBe(60)
    expect(base.outerFrame.right.width).toBe(60)
    expect(w.findAll('[data-position="4"], [data-position="5"], [data-position="6"], [data-position="8"], [data-position="10"]')).toHaveLength(0)
    expect(w.findAll('[data-testid="type6-subtype-rail"]')).toHaveLength(0)
    const fill = w.get('[data-testid="filling-surface"]')
    expect(Number(fill.attributes('x'))).toBe(base.gate.x + 65)
    expect(Number(fill.attributes('y'))).toBe(base.gate.y + 65)
    expect(Number(fill.attributes('width'))).toBe(base.gate.width - 130)
    expect(Number(fill.attributes('height'))).toBe(base.gate.height - 130)
  })
  it('mirrors the yard view and preserves reverse, independent yard and schematic colors and hidden filling', async () => {
    const s = useWicketFormStore()
    const w = draw()
    expect(w.get('[data-testid="filling-surface"]').attributes('fill')).toBe('#123456')
    await w.get('[data-testid="type6-view-yard"]').trigger('click')
    expect(w.get('svg > g').attributes('transform')).toBe('translate(1000 0) scale(-1 1)')
    expect(w.get('[data-testid="filling-surface"]').attributes('fill')).toBe('#654321')
    s.fillSide = 2; s.idYard = 20; s.colorYardHex = '#abcdef'
    await w.vm.$nextTick()
    expect(w.get('[data-testid="filling-surface"]').attributes('fill')).toBe('#abcdef')
    await w.get('[data-testid="type6-color-schematic"]').trigger('click')
    expect(w.get('[data-testid="filling-surface"]').attributes('fill')).toBe('#bfdbfe')
    await w.get('[data-testid="type6-show-fill"]').trigger('click')
    expect(w.find('[data-testid="filling-surface"]').exists()).toBe(false)
  })
  it.each([['lowerNet', 1], ['upperNet', 1], ['upperAndLowerNet', 2], ['sideNet', 1]] as const)('keeps common subtype dividers for %s', (shieldType, rails) => {
    const s = useWicketFormStore(); s.shieldType = shieldType; s.grilleLocation = 'hinge'
    const w = draw()
    expect(w.findAll('[data-testid="type6-subtype-rail"]')).toHaveLength(rails)
    expect(w.findAll('[data-testid="type6-net"]')).toHaveLength(rails)
    expect(w.find('[data-testid="filling-surface"]').exists()).toBe(true)
  })
  it.each(['left', 'right'] as const)('keeps common hinge layering for the %s hinge side and both opening directions', async hingeSide => {
    const s = useWicketFormStore()
    for (const opensOutward of [true, false]) {
      s.openingOrientation = { hingeSide, opensOutward }
      const w = draw()
      const behind = () => w.html().indexOf('data-testid="type6-hinges"') < w.html().indexOf('data-testid="type6-outer-frame"')
      expect(behind()).toBe(!opensOutward)
      await w.get('[data-testid="type6-view-yard"]').trigger('click')
      expect(behind()).toBe(opensOutward)
      w.unmount()
    }
  })
  it('keeps rear jumper dashed from the street and in the yard foreground', async () => {
    const s = useWicketFormStore(); s.jumperPlacement = 'behind'; s.jumperProfile = { sizeA: 60, sizeB: 60 }
    const w = draw()
    expect(w.get('[data-testid="type6-jumper-background"]').attributes('stroke-dasharray')).toBe('12 8')
    await w.get('[data-testid="type6-view-yard"]').trigger('click')
    expect(w.find('[data-testid="type6-jumper-background"]').exists()).toBe(false)
    expect(w.get('[data-testid="type6-jumper-foreground"]').attributes('stroke-dasharray')).toBeUndefined()
  })
  it('keeps supplied mesh imagery and its one millimetre space allowance', async () => {
    const s = useWicketFormStore(); s.shieldType = 'upperNet'; s.heightTopPart = '300'
    s.upperGrilleNetImage = '/mesh.png'; s.netWidthProviderTop = ''
    const w = draw()
    expect(w.get('[data-testid="type6-net"] image').attributes('href')).toBe('/mesh.png')
    const emptyY = Number(w.get('[data-testid="filling-surface"]').attributes('y'))
    s.netWidthProviderTop = '1000'
    await w.vm.$nextTick()
    expect(Number(w.get('[data-testid="filling-surface"]').attributes('y'))).toBe(emptyY + 1)
  })
  it('ignores a stale orientation when filling is absent', () => {
    const s = useWicketFormStore(); s.fillSide = 0; s.raspolozheniyePolotna = ''
    const w = draw()
    expect(w.find('[data-testid="type6-drawing-svg"]').exists()).toBe(true)
    expect(w.find('[data-testid="filling-surface"]').exists()).toBe(false)
  })
})
