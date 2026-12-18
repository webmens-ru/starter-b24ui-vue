import { effectScope, ref } from 'vue'
import { beforeEach, expect, it } from 'vitest'
import { useWicketStepDraft } from './wicketStepDraft'

function mountDraft(productRowId: number, step: string, value: string) {
  const scope = effectScope()
  const field = ref(value)
  const draft = scope.run(() => useWicketStepDraft({ orderId: 42, productRowId, modelId: '3' }, step, { field }))!
  draft.restore()
  return { field, draft, stop: () => scope.stop() }
}

beforeEach(() => {
  sessionStorage.clear()
  delete window._WICKET_DRAFT_OWNER_
})

it('restores a draft only for the same row, step and confirmed values', () => {
  const original = mountDraft(7, 'page7', '1000')
  original.field.value = '1100'
  original.stop()

  const otherRow = mountDraft(8, 'page7', '1000')
  const otherStep = mountDraft(7, 'page5', '1000')
  const reopened = mountDraft(7, 'page7', '1000')
  expect(otherRow.field.value).toBe('1000')
  expect(otherStep.field.value).toBe('1000')
  expect(reopened.field.value).toBe('1100')
  expect(reopened.draft.hasChanges()).toBe(true)
  otherRow.stop()
  otherStep.stop()
  reopened.stop()

  const updated = mountDraft(7, 'page7', '1200')
  expect(updated.field.value).toBe('1200')
  expect(updated.draft.hasChanges()).toBe(false)
  updated.stop()
})

it('preserves a newer draft when an older confirmation finishes', () => {
  const step = mountDraft(7, 'page7', '1000')
  step.field.value = '1100'
  const sent = step.draft.snapshot()
  step.field.value = '1200'
  step.draft.confirmed(sent)
  step.stop()

  const reopened = mountDraft(7, 'page7', '1100')
  expect(reopened.field.value).toBe('1200')
  reopened.draft.confirmed(reopened.draft.snapshot())
  reopened.stop()
  expect(sessionStorage.length).toBe(0)
})

it('does not restore the previous user’s draft in the same tab', () => {
  window._WICKET_DRAFT_OWNER_ = 'first-user'
  const first = mountDraft(7, 'page7', '1000')
  first.field.value = '1100'
  first.stop()

  window._WICKET_DRAFT_OWNER_ = 'second-user'
  const second = mountDraft(7, 'page7', '1000')
  expect(second.field.value).toBe('1000')
  second.stop()
})
