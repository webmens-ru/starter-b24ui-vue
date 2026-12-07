import { expect, it, vi } from 'vitest'
import { loadMaterialTable } from './materialTableSort'

it('collects rows from every catalog page for sorting', async () => {
  const pagination = { page: 1, pageCount: 3, pageSize: 1, totalCount: 3 }
  const fetchPage = vi.fn(async (page: number) => ({
    table: [{ id: page }],
    pagination: { ...pagination, page },
  }))
  expect(await loadMaterialTable(fetchPage)).toEqual({
    table: [{ id: 1 }, { id: 2 }, { id: 3 }],
    pagination,
  })
  expect(fetchPage.mock.calls).toEqual([[1], [2], [3]])
})

it('stops collecting pages when the filters have changed', async () => {
  const fetchPage = vi.fn(async (page: number) => ({
    table: [{ id: page }],
    pagination: { page, pageCount: 4, pageSize: 1, totalCount: 4 },
  }))
  await loadMaterialTable(fetchPage, () => fetchPage.mock.calls.length < 2)
  expect(fetchPage.mock.calls).toEqual([[1], [2]])
})
