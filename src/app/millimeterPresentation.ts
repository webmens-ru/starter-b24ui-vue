const wholeMillimeters = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 0,
  useGrouping: false,
})

const materialThickness = new Intl.NumberFormat('ru-RU', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  useGrouping: false,
})

type Dimension = string | number | null | undefined

function formatDimension(value: Dimension, formatter: Intl.NumberFormat): string {
  if (value == null || String(value).trim() === '') return ''
  const source = String(value)
  const suffix = source.match(/\s*мм\s*$/u)?.[0] ?? ''
  const number = Number(source.slice(0, source.length - suffix.length).replace(',', '.'))
  if (!Number.isFinite(number)) return source
  return formatter.format(number).replace(/^-0(?=,?0*$)/u, '0') + suffix
}

export function formatMillimeters(value: Dimension): string {
  return formatDimension(value, wholeMillimeters)
}

export function formatMaterialThickness(value: Dimension): string {
  return formatDimension(value, materialThickness)
}

export function unchangedMillimeters(value: Dimension, reference: Dimension): boolean {
  return value != null && reference != null && String(value).trim() !== ''
    && String(reference).trim() !== '' && Number(value) === Number(reference)
}

export function millimeterInputValue(value: Dimension, reference: Dimension): string {
  return unchangedMillimeters(value, reference) ? formatMillimeters(value) : String(value ?? '')
}
