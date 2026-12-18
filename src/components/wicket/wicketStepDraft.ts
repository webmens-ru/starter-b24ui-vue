import { watch, type Ref } from 'vue'

type DraftValue = string | number | boolean | null
type DraftFields = Record<string, Ref<DraftValue>>
type DraftContext = { orderId: number | string | null, productRowId: number | string | null, modelId: number | string }

export function useWicketStepDraft(context: DraftContext, step: string, fields: DraftFields) {
  const owner = window._WICKET_DRAFT_OWNER_ || (import.meta.env.MODE === 'test' ? 'test-user' : '')
  const key = owner && context.orderId && context.productRowId && context.modelId
    ? JSON.stringify(['wicket-step-draft-v1', owner, String(context.orderId), String(context.productRowId), String(context.modelId), step])
    : null
  let ready = false
  let baseline = ''
  const snapshot = () => JSON.stringify(Object.fromEntries(
    Object.entries(fields).map(([name, field]) => [name, field.value]),
  ))

  function updateStorage(operation: (storage: Storage, key: string) => void): void {
    if (!key) return
    try {
      operation(window.sessionStorage, key)
    } catch {
      // The form still works when browser storage is unavailable.
    }
  }

  function restore(): void {
    baseline = snapshot()
    updateStorage((storage, key) => {
      const serialized = storage.getItem(key)
      if (serialized === null) return
      const draft = JSON.parse(serialized) as { baseline: string, values: Record<string, DraftValue> }
      if (draft.baseline !== baseline) {
        storage.removeItem(key)
        return
      }
      for (const [name, field] of Object.entries(fields)) {
        const value = draft.values[name]
        if (value !== undefined) field.value = value
      }
    })
    ready = true
  }

  watch(snapshot, values => {
    if (!ready) return
    updateStorage((storage, key) => {
      if (values === baseline) storage.removeItem(key)
      else storage.setItem(key, JSON.stringify({ baseline, values: JSON.parse(values) }))
    })
  }, { flush: 'sync' })

  function confirmed(values: string): void {
    baseline = values
    const current = snapshot()
    updateStorage((storage, key) => {
      if (current === values) storage.removeItem(key)
      else storage.setItem(key, JSON.stringify({ baseline, values: JSON.parse(current) }))
    })
  }

  return { restore, snapshot, confirmed, hasChanges: () => ready && snapshot() !== baseline }
}
