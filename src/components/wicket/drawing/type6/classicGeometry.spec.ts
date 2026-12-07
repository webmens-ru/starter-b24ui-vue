import { expect, it } from 'vitest'
import { buildClassic } from './classicGeometry'
it('starts at the bottom with 2 mm, preserves pitch and adds a cropped top lamella only when needed', () => {
 const a = { x: 60, y: 60, width: 646, height: 1765 }
 const normal = buildClassic(a, 115, 90, 40)
 expect(normal).toHaveLength(19)
 expect(normal[0]).toEqual({ x: 68, y: 1708, width: 630, height: 115 })
 expect(normal[0].y - normal[1].y).toBe(90)
 expect(normal[18].y).toBe(88)
 const extra = buildClassic(a, 115, 90, 20)
 expect(extra).toHaveLength(20)
 expect(extra[19].y).toBe(60)
 expect(extra[19].height).toBe(53)
})
it('does not use a gap instead of nominal overlap', () => {
 const p = buildClassic({ x: 0, y: 0, width: 700, height: 1500 },115,90,40)
 expect(p[1].y + p[1].height - p[0].y).toBe(25)
})
