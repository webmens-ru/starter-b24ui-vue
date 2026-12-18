import type { Ref } from 'vue'

/** Rolls back the fields staged by a backend confirmation after a failed request. */
export function captureWicketFields(fields: readonly Ref<unknown>[]): () => void {
  const values = fields.map(({ value }) => value !== null && typeof value === 'object'
    ? JSON.parse(JSON.stringify(value)) as unknown
    : value)
  return () => fields.forEach((field, index) => { field.value = values[index] })
}
