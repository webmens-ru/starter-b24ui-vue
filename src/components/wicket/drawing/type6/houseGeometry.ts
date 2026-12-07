import type { FillingArea } from '../fillings/fillingDrawingTypes'
/** One exceptional interval; lamellas are always whole. */
export function buildHouse(area: FillingArea, width: number, step: number, count: number, bottom: number, top: number, code: string): FillingArea[] {
 if (![area.width,area.height,width,step,count,bottom,top].every(Number.isFinite) || width<=0 || step<=0 || step>width || !Number.isInteger(count) || count<1 || count>10000 || bottom<2 || bottom>10 || top<0) throw new Error('Проверьте раскладку домика.')
 const edge=count===1?step:area.height-bottom-top-width-(count-2)*step
 const length=10*Math.floor((area.width-10+1e-8)/10), side=(area.width-length)/2
 if (length<=0 || side<5 || side>10 || edge<=0 || edge>step+1e-8 || count===1 && Math.abs(area.height-bottom-top-width)>1e-8) throw new Error('Домик не помещается без подрезки.')
 const exceptionalTop=code==='edge_top'||code==='manual_top'
 let y=area.y+area.height-bottom-width
 return Array.from({length:count},(_,i)=>{
  if(i>0) y-=i===(exceptionalTop?count-1:1)?edge:step
  return {x:area.x+side,y,width:length,height:width}
 })
}
