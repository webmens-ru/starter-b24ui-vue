import { expect, it } from 'vitest'
import { buildHouse } from './houseGeometry'
const a = { x: 60, y: 60, width: 646, height: 1765 }
it('draws whole lamellas with nominal pitch and configured offsets', () => {
 const p=buildHouse(a,115,90,19,2,28,'top_gap')
 expect(p).toHaveLength(19)
 expect(p[0]).toEqual({x:68,y:1708,width:630,height:115})
 expect(p[18].y).toBe(88)
 expect(p.every(x=>x.height===115)).toBe(true)
})
it.each(['manual_top','manual_bottom'])('changes just one extreme interval for %s', code => {
 const p=buildHouse(a,115,90,19,2,38,code)
 const steps=p.slice(1).map((r,i)=>p[i].y-r.y)
 expect(steps.filter(s=>s===80)).toHaveLength(1)
 expect(steps.filter(s=>s===90)).toHaveLength(17)
 expect(steps[code==='manual_top'?17:0]).toBe(80)
 expect(p[18].y).toBe(98)
})
it('refuses a layout needing a larger pitch instead of cutting',()=>{
 expect(()=>buildHouse(a,115,90,19,2,0,'manual_top')).toThrow()
})
