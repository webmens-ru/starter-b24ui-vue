import { useWicketDrawingPreview } from './drawing/wicketDrawingPreview'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { saveWicketData } from '../../app/api/wicket'
import { fillingMaterialGroupLabel, hasInvalidFillingGroupSelection, type FillingMaterialGroup } from '../../app/fillingMaterialGroups'
import { fillingOrientationLabel } from '../../app/fillingOrientations'
import { fillingSideCountLabel, hasInvalidFillingSideCountSelection } from '../../app/fillingSideCounts'
import { participantRoleLabel } from '../../app/participantRoles'
import { useCalculation } from '../../composables/useCalculation'
import { createStepLeaveAttempt } from './stepLeaveAttempt'
import { useWicketStepDraft } from './wicketStepDraft'

export function useSingleSideFillingConfirmation(group: FillingMaterialGroup, emitNext: () => void) {
  const calc = useCalculation()
  const context = calc.getCurrentProductRowContext()
  const selection = {
    fillSide: ref(calc.fillSide.value ?? 1),
    providesMaterial: ref(calc.providesMaterial.value),
    raspolozheniyePolotna: ref(group === 'louver' && !calc.idFacade.value ? 'horizontal' as const : calc.raspolozheniyePolotna.value),
    materialFacadeGlob: ref(calc.materialFacadeGlob.value),
    materialYardGlob: ref(calc.materialYardGlob.value),
    customerFillingNote: ref(calc.customerFillingNote.value),
  }
  const { fillSide, providesMaterial, raspolozheniyePolotna, materialFacadeGlob, materialYardGlob, customerFillingNote } = selection
  const draft = useWicketStepDraft(context, 'page2', selection)
  useWicketDrawingPreview(() => {
    const { fillSide, raspolozheniyePolotna, materialFacadeGlob, materialYardGlob } = selection
    const hasFacade = fillSide.value !== 0
    const hasYard = fillSide.value === 2
    return {
      fillSide: fillSide.value,
      raspolozheniyePolotna: raspolozheniyePolotna.value,
      materialFacadeGlob: hasFacade ? materialFacadeGlob.value : null,
      materialYardGlob: hasYard ? materialYardGlob.value : null,
      ...(!hasFacade || materialFacadeGlob.value !== calc.materialFacadeGlob.value ? { idFacade: '' } : {}),
      ...(!hasYard || materialYardGlob.value !== calc.materialYardGlob.value ? { idYard: '' } : {}),
    }
  })

  const saving = ref(false)
  const error = ref('')
  const invalid = computed(() => hasInvalidFillingSideCountSelection(fillSide.value)
    || (fillSide.value !== 0 && (hasInvalidFillingGroupSelection(materialFacadeGlob.value, materialYardGlob.value)
      || (providesMaterial.value === 'customer' && !customerFillingNote.value.trim()))))

  function chooseFillingSideCount(): void {
    fillSide.value = 1
  }

  function chooseMaterialGroup(): void {
    materialFacadeGlob.value = group
    materialYardGlob.value = null
  }

  let disposed = false
  onBeforeUnmount(() => { disposed = true })
  const current = () => !disposed && calc.orderId.value === context.orderId
    && calc.productRowId.value === context.productRowId
    && String(calc.modelId.value) === String(context.modelId)

  async function save(): Promise<boolean> {
    if (invalid.value || saving.value || !current()) return false
    const values = draft.snapshot()
    const empty = fillSide.value === 0
    const orientation = raspolozheniyePolotna.value
    const provider = providesMaterial.value
    const note = !empty && provider === 'customer' ? customerFillingNote.value.trim() : ''
    saving.value = true
    error.value = ''
    try {
      await saveWicketData({
        ...calc.getBaseSavePayload(),
        providesMaterial: provider,
        fillingOrientationCode: orientation || null,
        customerSidingNote: note || null,
        idYard: null,
        manufacturerYardId: null,
        colorYardId: null,
        ...(empty ? { fillingSideCount: 0 } : {
          fillSide: 1,
          materialFacadeGlob: group,
          materialYardGlob: null,
          materialSupplierYard: null,
          materialYard: null,
          formYard: null,
          thicknessYard: null,
          typeOfCoatingYard: null,
          colorYard: null,
          priceYard: null,
          deliveryTimeYard: null,
          inStockYard: null,
        }),
      })
    } catch {
      if (current()) error.value = 'Не удалось сохранить заполнение. Нажмите «Далее», чтобы повторить.'
      return false
    } finally {
      saving.value = false
    }
    if (!current()) return false
    calc.fillSide.value = empty ? 0 : 1
    calc.providesMaterial.value = provider
    calc.raspolozheniyePolotna.value = orientation
    calc.customerFillingNote.value = note
    if (empty) {
      calc.clearFilling()
    } else {
      calc.materialFacadeGlob.value = group
      calc.materialYardGlob.value = null
      calc.resetYardFilling()
    }
    calc.updateOrCreateBlock('filling', [
      ...(empty ? [] : [{ paramCode: 'fillingProvider', name: 'Материал заполнения', value: participantRoleLabel('provide', provider) }]),
      { paramCode: 'sideCount', name: 'Сторона заполнения', value: fillingSideCountLabel(calc.fillSide.value) },
      ...(empty ? [] : [{ paramCode: 'facadeGroup', name: 'Материал заполнения (фасад)', value: fillingMaterialGroupLabel(group) }]),
    ], 'Заполнение')
    if (orientation) {
      calc.updateOrCreateBlock('fillingOrientation', [
        { paramCode: 'fillingOrientation', name: 'Расположение полотна', value: fillingOrientationLabel(orientation) },
      ], 'Расположение полотна')
    }
    draft.confirmed(values)
    return !draft.hasChanges()
  }

  onMounted(() => {
    calc.setActivePage('page2')
    draft.restore()
  })

  const { next } = createStepLeaveAttempt(save, emitNext)
  function validateBeforeLeave(direction?: 'back' | 'forward'): boolean {
    return !saving.value && (direction === 'back' || (!invalid.value && !draft.hasChanges()))
  }

  return { selection, saving, error, invalid, next, validateBeforeLeave, chooseFillingSideCount, chooseMaterialGroup }
}
