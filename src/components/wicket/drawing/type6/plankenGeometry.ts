import type { FillingArea } from '../fillings/fillingDrawingTypes'
/** Geometry is measured from the whole frame opening, not its legacy 5 mm inset. */
export function buildPlanken(area: FillingArea, width: number, count: number, bottom: number, top: number): FillingArea[] {
 if (![area.x, area.y, area.width, area.height, width, count, bottom, top].every(Number.isFinite)
  || width <= 0 || count < 2 || count > 10000 || !Number.isInteger(count) || bottom < 2 || bottom > 30 || top < 0 || top > 30) throw new Error('Проверьте параметры планкена.')
 const length = 10 * Math.floor((area.width - 10 + 1e-8) / 10)
 const side = (area.width - length) / 2
 const gap = (area.height - bottom - top - count * width) / (count - 1)
 if (length <= 0 || side < 5 || side > 10 || gap < 1 - 1e-8) throw new Error('Раскладка не подходит для текущего проёма.')
 return Array.from({ length: count }, (_, index) => ({ x: area.x + side, y: area.y + top + index * (width + gap), width: length, height: width }))
}
