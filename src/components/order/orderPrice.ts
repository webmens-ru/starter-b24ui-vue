import type { ProductRowSummary } from '../../app/api/productRows'

const rubleFormatter = new Intl.NumberFormat('ru-RU', {
  style: 'currency',
  currency: 'RUB',
})

export function formatOrderPrice(value: number | null): string | null {
  return value === null ? null : rubleFormatter.format(value)
}

export function compositionPrice(rows: ProductRowSummary[], field: 'dealerTotalPrice' | 'retailTotalPrice'): number | null {
  if (rows.some(row => row[field] === null)) return null
  return rows.reduce((total, row) => total + Math.round((row[field] ?? 0) * 100), 0) / 100
}
