import { computed, ref, watch, type Ref } from 'vue'
import type { LamelRow, SidingPagination } from '../../../app/api/wicket'

export function useLamelNameSearch(rows: Ref<LamelRow[]>, pagination: Ref<SidingPagination>) {
  const nameSearch = ref('')
  const query = computed(() => nameSearch.value.trim().toLocaleLowerCase('ru'))

  function matchesName(row: LamelRow): boolean {
    return row.material.toLocaleLowerCase('ru').includes(query.value)
  }

  const matchingRows = computed(() => query.value ? rows.value.filter(matchesName) : rows.value)
  const filteredPagination = computed(() => {
    if (!query.value) return pagination.value
    const { page, pageSize } = pagination.value
    const totalCount = matchingRows.value.length
    const pageCount = Math.max(1, Math.ceil(totalCount / pageSize))
    return { page: Math.min(page, pageCount), pageSize, pageCount, totalCount }
  })

  function goToPage(page: number): void {
    if (page < 1 || page > filteredPagination.value.pageCount) return
    pagination.value.page = page
  }

  watch(query, () => goToPage(1))
  return { nameSearch, matchesName, matchingRows, filteredPagination, goToPage }
}
