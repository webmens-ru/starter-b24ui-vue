import { expect, it } from 'vitest'
import { buildPlanken } from './plankenGeometry'
it('uses the full opening, exact offsets and equal clear gaps', () => {
 const parts = buildPlanken({ x: 60, y: 60, width: 646, height: 1765 }, 100, 16, 2, 0)
 expect(parts).toHaveLength(16)
 expect(parts[0]).toEqual({ x: 68, y: 60, width: 630, height: 100 })
 expect(parts[15].y + parts[15].height).toBeCloseTo(1823)
 const gaps = parts.slice(1).map((p, i) => p.y - parts[i].y - 100)
 gaps.forEach(g => expect(g).toBeCloseTo(163 / 15))
})
it('recalculates both offsets and count and never draws overlapping invalid rows', () => {
 const area = { x: 0, y: 0, width: 700, height: 1500 }
 const parts = buildPlanken(area, 100, 13, 10, 20)
 expect(parts[0].y).toBe(20)
 expect(parts[12].y + 100).toBeCloseTo(1490)
 expect(() => buildPlanken(area, 100, 16, 2, 0)).toThrow()
 expect(() => buildPlanken(area, 100, 1, 2, 0)).toThrow()
})
