import { computed, ref, watch, type Ref } from 'vue'
import type { LamelRow, SidingPagination } from '../../../app/api/wicket'

export function useLamelNameSearch(rows: Ref<LamelRow[]>, pagination: Ref<SidingPagination>) {
  const selectedNameIds = ref<string[]>([])
  const selectedIds = computed(() => new Set(selectedNameIds.value))
  const nameOptions = computed(() => rows.value.map(row => ({ id: String(row.id), name: row.material })))

  function matchesName(row: LamelRow): boolean {
    return selectedIds.value.size === 0 || selectedIds.value.has(String(row.id))
  }

  const matchingRows = computed(() => rows.value.filter(matchesName))
  const filteredPagination = computed(() => {
    if (!selectedIds.value.size) return pagination.value
    const { page, pageSize } = pagination.value
    const totalCount = matchingRows.value.length
    const pageCount = Math.max(1, Math.ceil(totalCount / pageSize))
    return { page: Math.min(page, pageCount), pageSize, pageCount, totalCount }
  })

  function goToPage(page: number): void {
    if (page < 1 || page > filteredPagination.value.pageCount) return
    pagination.value.page = page
  }

  watch(selectedNameIds, () => goToPage(1))
  return { selectedNameIds, nameOptions, matchesName, matchingRows, filteredPagination, goToPage }
}
