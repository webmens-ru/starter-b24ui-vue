import { ref, type Ref } from 'vue'
import { useWicketStepDraft } from '../wicketStepDraft'

export function useMaterialStepConfirmation<Row extends { id: string | number }>(
  context: Parameters<typeof useWicketStepDraft>[0],
  step: string,
  selection: Ref<Row | null>,
  rows: Ref<Row[]>,
  persist: (row: Row) => Promise<boolean>,
  emitNext: () => void,
) {
  const selectedId = ref<string | null>(null)
  const saving = ref(false)
  const saveError = ref('')
  const draft = useWicketStepDraft(context, step, { selectedId })

  function select(row: Row): void {
    if (saving.value) return
    selection.value = row
    selectedId.value = String(row.id)
    saveError.value = ''
  }

  function restore(): void {
    selectedId.value = selection.value ? String(selection.value.id) : null
    draft.restore()
    const row = rows.value.find(item => String(item.id) === selectedId.value)
    if (row) selection.value = row
  }

  async function confirm(): Promise<void> {
    const row = selection.value
    if (!row || saving.value) return
    const values = draft.snapshot()
    saving.value = true
    saveError.value = ''
    try {
      if (!await persist(row)) {
        saveError.value = 'Не удалось сохранить заполнение. Повторите попытку.'
        return
      }
      draft.confirmed(values)
      emitNext()
    } finally {
      saving.value = false
    }
  }

  return { select, restore, confirm, saving, saveError, hasChanges: draft.hasChanges }
}
