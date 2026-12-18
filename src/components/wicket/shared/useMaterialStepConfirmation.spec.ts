import { effectScope, ref } from 'vue'
import { beforeEach, expect, it, vi } from 'vitest'
import { useMaterialStepConfirmation } from './useMaterialStepConfirmation'

const context = { orderId: 42, productRowId: 7, modelId: '5' }
const first = { id: 1 }
const second = { id: 2 }

beforeEach(() => sessionStorage.clear())

function fixture(productRowId = context.productRowId) {
  const scope = effectScope()
  const selection = ref<typeof first | null>(first)
  const rows = ref([first, second])
  const persist = vi.fn<(row: typeof first) => Promise<boolean>>().mockResolvedValue(true)
  const next = vi.fn()
  const confirmation = scope.run(() => useMaterialStepConfirmation(
    { ...context, productRowId }, 'page2_facade_sp', selection, rows, persist, next,
  ))!
  confirmation.restore()
  return { scope, selection, persist, next, confirmation }
}

it('restores a catalog draft only in its original product row and persists it once on confirmation', async () => {
  const original = fixture()
  original.confirmation.select(second)
  expect(original.persist).not.toHaveBeenCalled()
  original.scope.stop()

  const unrelated = fixture(8)
  expect(unrelated.selection.value).toEqual(first)
  unrelated.scope.stop()

  const reopened = fixture()
  expect(reopened.selection.value).toEqual(second)
  expect(reopened.persist).not.toHaveBeenCalled()
  await reopened.confirmation.confirm()
  expect(reopened.persist).toHaveBeenCalledExactlyOnceWith(second)
  expect(reopened.next).toHaveBeenCalledOnce()
  expect(reopened.confirmation.hasChanges()).toBe(false)
  reopened.scope.stop()
})

it('preserves the local choice after a rejected confirmation', async () => {
  const step = fixture()
  step.confirmation.select(second)
  step.persist.mockResolvedValueOnce(false)

  await step.confirmation.confirm()

  expect(step.next).not.toHaveBeenCalled()
  expect(step.selection.value).toEqual(second)
  expect(step.confirmation.hasChanges()).toBe(true)
  expect(step.confirmation.saveError.value).toContain('Не удалось сохранить')
  step.scope.stop()
})
