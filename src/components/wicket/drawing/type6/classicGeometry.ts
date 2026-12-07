import type { FillingArea } from '../fillings/fillingDrawingTypes'
export function buildClassic(area: FillingArea, width: number, step: number, topHeight: number): FillingArea[] {
 if (![area.width, area.height, width, step, topHeight].every(Number.isFinite) || width <= 0 || step <= 0 || step > width || topHeight < 0 || area.height < width + 2) throw new Error('Проверьте параметры классики.')
 const length = 10 * Math.floor((area.width - 10 + 1e-8) / 10)
 const side = (area.width - length) / 2
 const whole = Math.floor((area.height - 2 - width + 1e-8) / step) + 1
 const residual = Math.max(0, area.height - 2 - width - (whole - 1) * step)
 const count = whole + Number(residual > topHeight + 1e-8)
 if (length <= 0 || side < 5 || side > 10 || count > 10000) throw new Error('Размеры не подходят.')
 return Array.from({ length: count }, (_, index) => {
  const y = area.y + area.height - 2 - width - index * step
  return { x: area.x + side, y: Math.max(area.y, y), width: length, height: Math.min(width, y + width - area.y) }
 })
}
