import { computed, ref } from 'vue'
import type { SidingPagination } from '../../../app/api/wicket'

type SortDirection = 'ascending' | 'descending'
type SortValue = string | number | boolean | null | undefined
type Column<Row> = { code: string; label: string; value: (row: Row) => SortValue }

const collator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' })

export function numericMaterialValue(value: string | number | null | undefined): number | undefined {
  if (value == null || String(value).trim() === '') return undefined
  const parsed = Number(String(value).replace(',', '.'))
  return Number.isFinite(parsed) ? parsed : undefined
}

export function useMaterialTableSort<Row>(
  rows: () => readonly Row[],
  columns: Column<Row>[],
  paginate?: () => SidingPagination,
  resetPage?: () => void,
  initialColumn = 'price',
) {
  const sortColumn = ref(initialColumn)
  const sortDirection = ref<SortDirection>('descending')

  function sortBy(code: string): void {
    sortDirection.value = sortColumn.value === code
      ? (sortDirection.value === 'ascending' ? 'descending' : 'ascending')
      : (code === 'selected' ? 'descending' : 'ascending')
    sortColumn.value = code
    resetPage?.()
  }

  const sortedRows = computed(() => {
    const value = columns.find(column => column.code === sortColumn.value)!.value
    const direction = sortDirection.value === 'ascending' ? 1 : -1
    const sorted = rows().map(row => ({ row, value: value(row) })).sort((left, right) => {
      if (left.value == null || left.value === '') return right.value == null || right.value === '' ? 0 : 1
      if (right.value == null || right.value === '') return -1
      const comparison = typeof left.value !== 'string' && typeof right.value !== 'string'
        ? Number(left.value) - Number(right.value)
        : collator.compare(String(left.value), String(right.value))
      return comparison * direction
    })
    const page = paginate?.()
    const offset = page ? (page.page - 1) * page.pageSize : 0
    return (page && page.pageSize > 0 ? sorted.slice(offset, offset + page.pageSize) : sorted).map(({ row }) => row)
  })

  return { sortColumn, sortDirection, sortedRows, sortBy }
}

export async function loadMaterialTable<Row>(
  fetchPage: (page: number) => Promise<{ table: Row[]; pagination: SidingPagination }>,
  isCurrent = () => true,
): Promise<{ table: Row[]; pagination: SidingPagination }> {
  const first = await fetchPage(1)
  const table = [...first.table]
  for (let page = 2; page <= first.pagination.pageCount && isCurrent(); page++) {
    table.push(...(await fetchPage(page)).table)
  }
  return { table, pagination: first.pagination }
}
