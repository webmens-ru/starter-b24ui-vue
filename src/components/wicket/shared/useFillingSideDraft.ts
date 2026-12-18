import { useWicketDrawingPreview } from '../drawing/wicketDrawingPreview'
import { computed, ref } from 'vue'
import type { useCalculation } from '../../../composables/useCalculation'
import { useWicketStepDraft } from '../wicketStepDraft'
import { hasInvalidFillingGroupSelection } from '../../../app/fillingMaterialGroups'
import { hasInvalidFillingSideCountSelection } from '../../../app/fillingSideCounts'

export function useFillingSideDraft(calc: ReturnType<typeof useCalculation>) {
  const selection = {
    fillSide: ref(calc.fillSide.value),
    providesMaterial: ref(calc.providesMaterial.value),
    raspolozheniyePolotna: ref(calc.raspolozheniyePolotna.value),
    materialFacadeGlob: ref(calc.materialFacadeGlob.value),
    materialYardGlob: ref(calc.materialYardGlob.value),
    customerFillingNote: ref(calc.customerFillingNote.value),
  }
  const noteMissing = computed(() => selection.fillSide.value !== 0
    && selection.providesMaterial.value === 'customer' && !selection.customerFillingNote.value.trim())
  const draft = useWicketStepDraft(calc.getCurrentProductRowContext(), 'page2', selection)
  useWicketDrawingPreview(() => {
    const { fillSide, raspolozheniyePolotna, materialFacadeGlob, materialYardGlob } = selection
    const hasFacade = fillSide.value !== 0
    const hasYard = fillSide.value === 2
    return {
      fillSide: fillSide.value,
      raspolozheniyePolotna: raspolozheniyePolotna.value,
      materialFacadeGlob: hasFacade ? materialFacadeGlob.value : null,
      materialYardGlob: hasYard ? materialYardGlob.value : null,
      ...(!hasFacade || materialFacadeGlob.value !== calc.materialFacadeGlob.value ? { idFacade: '', fillingFacadeReady: false } : {}),
      ...(!hasYard || materialYardGlob.value !== calc.materialYardGlob.value ? { idYard: '', fillingYardReady: false } : {}),
    }
  })

  const saving = ref(false)
  const saveError = ref('')
  const invalid = computed(() => noteMissing.value
    || hasInvalidFillingSideCountSelection(selection.fillSide.value)
    || hasInvalidFillingGroupSelection(selection.materialFacadeGlob.value, selection.materialYardGlob.value))

  async function confirm(save: () => Promise<void>, emitNext: () => void): Promise<void> {
    if (saving.value || invalid.value) return
    const values = draft.snapshot()
    saving.value = true
    saveError.value = ''
    try {
      await save()
      draft.confirmed(values)
      if (!draft.hasChanges()) emitNext()
    } catch {
      saveError.value = 'Не удалось сохранить заполнение. Повторите попытку.'
    } finally {
      saving.value = false
    }
  }

  return { selection, invalid, saving, saveError, confirm, ...draft }
}
