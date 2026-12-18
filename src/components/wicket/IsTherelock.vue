<script setup lang="ts">
import { useWicketStepDraft } from './wicketStepDraft'
import { participantRoleLabel } from '../../app/participantRoles'
import { isOptionPresence, optionPresenceLabel, optionPresenceOptions, parseOptionPresence, type OptionPresenceSelection } from '../../app/optionPresence'
import { ref, computed, onMounted } from 'vue'
import { useCalculation } from '../../composables/useCalculation'
import { saveWicketData, recalculate } from '../../app/api/wicket'

const emit = defineEmits<{
  (e: 'next'): void
  (e: 'back'): void
}>()

const calc = useCalculation()

// ─── Поля формы ──────────────────────────────────────────────────────────────
const presence = ref<OptionPresenceSelection>(null)
const presenceOptions = optionPresenceOptions('lock')
const presenceError = ref('')
const providesLock = ref<string>('manufacturer')
const customerLockNote = ref('')
const noteError = ref('')
const pendingSelectionSaves = ref(0)

const showLockDetails = computed(() => presence.value === 1)
const showCustomerLockNote = computed(() => showLockDetails.value
  && (providesLock.value === 'customer' || providesLock.value === 'special'))

// ─── Группы радио ────────────────────────────────────────────────────────────
const providesOptions = [
  { value: 'manufacturer', label: 'Замок изготовителя стандартный' },
  { value: 'special', label: 'Замок изготовителя нестандартный' },
  { value: 'customer', label: 'Замок заказчика' },
]

// ─── Синхронизация + сохранение ──────────────────────────────────────────────
function syncCalcFields() {
  calc.isThereLockName.value = optionPresenceLabel(presence.value, 'lock')
  calc.isThereLock.value = presence.value
  calc.specialLockConfiguration.value = showLockDetails.value && providesLock.value === 'special'

  if (showLockDetails.value) {
    const usesCustomerLock = showCustomerLockNote.value
    const clearsCatalogLock = usesCustomerLock && (calc.providesLock.value !== 'customer' || calc.specialLockConfiguration.value)
    calc.providesLock.value = usesCustomerLock ? 'customer' : providesLock.value
    calc.lockInstaller.value = 'manufacturer'
    if (clearsCatalogLock) {
      calc.typeLock.value = ''
      calc.lockSetId.value = null
      calc.lockPenId.value = null
      calc.lockPenMaterialItemId.value = null
      calc.lockPenColor.value = ''
      calc.lockPenColorId.value = null
    }
  } else {
    calc.providesLock.value  = ''
    calc.lockInstaller.value = ''
    calc.typeLock.value      = ''
    calc.lockSetId.value    = null
    calc.lockPenId.value    = null
    calc.lockPenMaterialItemId.value = null
    calc.lockPenColor.value = ''
    calc.lockPenColorId.value = null
  }
}

function buildBlock() {
  const params: { paramCode?: string; name: string; value: string }[] = [
    { paramCode: 'presence', name: 'Замок есть/нет', value: optionPresenceLabel(calc.isThereLock.value, 'lock') },
  ]
  if (showLockDetails.value) {
    params.push({ paramCode: 'lockProvider', name: 'Замок предоставляет',    value: calc.specialLockConfiguration.value ? 'Особая конфигурация' : participantRoleLabel('provide', calc.providesLock.value) })
    params.push({ paramCode: 'lockInstaller', name: 'Врезку замка выполняет', value: participantRoleLabel('perform', calc.lockInstaller.value) })
    if (calc.providesLock.value === 'customer' && !calc.specialLockConfiguration.value) {
      params.push({ paramCode: 'lockType', name: 'Тип замка', value: 'Комплект заказчика' })
    }
  }
  calc.updateOrCreateBlock('lock', params, 'Замок')
}

async function save(): Promise<boolean> {
  if (pendingSelectionSaves.value > 0 || !isOptionPresence(presence.value)) return false
  const note = showCustomerLockNote.value ? customerLockNote.value.trim() : ''
  if (showCustomerLockNote.value && !note) return false
  presenceError.value = ''
  const previous = {
    isThereLockName: calc.isThereLockName.value,
    isThereLock: calc.isThereLock.value,
    providesLock: calc.providesLock.value,
    specialLockConfiguration: calc.specialLockConfiguration.value,
    lockInstaller: calc.lockInstaller.value,
    lockSetId: calc.lockSetId.value,
    typeLock: calc.typeLock.value,
    lockPenId: calc.lockPenId.value,
    lockPenMaterialItemId: calc.lockPenMaterialItemId.value,
    lockPenColor: calc.lockPenColor.value,
    lockPenColorId: calc.lockPenColorId.value,
  }
  syncCalcFields()
  buildBlock()
  pendingSelectionSaves.value++

  try {
    const hasLockSet = calc.isThereLock.value === 1
    const keepsCustomerNote = showCustomerLockNote.value
    await saveWicketData({
      ...calc.getBaseSavePayload(),
      lockSetId: hasLockSet ? calc.lockSetId.value : null,
      providesLock: hasLockSet ? (calc.providesLock.value || null) : null,
      specialLockConfiguration: calc.specialLockConfiguration.value ? 1 : 0,
      customerLockNote: note || null,
      lockInstaller: hasLockSet ? (calc.lockInstaller.value || null) : null,
      lockPenId: hasLockSet ? calc.lockPenId.value : null,
      lockPenMaterialItemId: hasLockSet ? calc.lockPenMaterialItemId.value : null,
      lockPenColorId: hasLockSet ? calc.lockPenColorId.value : null,
    })
    calc.customerLockNote.value = note
    if (!keepsCustomerNote) customerLockNote.value = ''
    noteError.value = ''
    buildBlock()
  } catch (e) {
    calc.isThereLockName.value = previous.isThereLockName
    calc.isThereLock.value = previous.isThereLock
    calc.providesLock.value = previous.providesLock
    calc.specialLockConfiguration.value = previous.specialLockConfiguration
    calc.lockInstaller.value = previous.lockInstaller
    calc.lockSetId.value = previous.lockSetId
    calc.typeLock.value = previous.typeLock
    calc.lockPenId.value = previous.lockPenId
    calc.lockPenMaterialItemId.value = previous.lockPenMaterialItemId
    calc.lockPenColor.value = previous.lockPenColor
    calc.lockPenColorId.value = previous.lockPenColorId
    buildBlock()
    console.warn('saveWicketData:', e)
    presenceError.value = 'Не удалось сохранить параметры замка. Повторите попытку.'
    return false
  } finally {
    pendingSelectionSaves.value--
  }

  if (calc.priceRetail.value && (previous.isThereLock !== calc.isThereLock.value
    || previous.providesLock !== calc.providesLock.value
    || previous.specialLockConfiguration !== calc.specialLockConfiguration.value
    || previous.lockInstaller !== calc.lockInstaller.value)) {
    try {
      const result = await recalculate({
        orderId: Number(calc.number.value),
        productRowId: calc.getCurrentProductRowContext().productRowId,
        productType:       calc.productType.value,
        model:              calc.model.value,
        modelId:           calc.modelId.value,
      })
      calc.updatePriceBlock(result.priceDealer, result.priceRetail)
    } catch (e) {
      console.warn('recalculate:', e)
    }
  }
  return true
}

// ─── Монтирование ────────────────────────────────────────────────────────────
const draft = useWicketStepDraft({ orderId: calc.orderId.value || calc.number.value || 0, productRowId: calc.productRowId.value, modelId: calc.modelId.value }, 'page9', { presence, providesLock, customerLockNote })

onMounted(() => {
  calc.setActivePage('page9')

  presence.value = parseOptionPresence(calc.isThereLock.value)
  providesLock.value = calc.specialLockConfiguration.value ? 'special' : calc.providesLock.value
  customerLockNote.value = calc.customerLockNote.value
  draft.restore()
})

function onSelectionChange(): void {
  noteError.value = ''
}

async function validateBeforeLeave(direction?: 'back' | 'forward'): Promise<boolean> {
  if (direction === 'back') return true
  const valid = isOptionPresence(presence.value)
  presenceError.value = valid ? '' : 'Выберите наличие замка'
  if (!valid || pendingSelectionSaves.value > 0) return false
  noteError.value = ''
  if (showCustomerLockNote.value && !customerLockNote.value.trim()) {
    noteError.value = 'Заполните примечание к замку'
    return false
  }
  const selectionChanged = presence.value !== calc.isThereLock.value
    || (showLockDetails.value && (
      providesLock.value !== (calc.specialLockConfiguration.value ? 'special' : calc.providesLock.value)
      || calc.lockInstaller.value !== 'manufacturer'
    ))
  return selectionChanged || (showCustomerLockNote.value && customerLockNote.value.trim() !== calc.customerLockNote.value)
    ? save()
    : true
}

async function next(): Promise<void> {
  const values = draft.snapshot()
  if (!await validateBeforeLeave()) return
  draft.confirmed(values)
  emit('next')
}

defineExpose({ validateBeforeLeave: (direction?: 'back' | 'forward') => direction === 'back' || (direction === 'forward' ? !draft.hasChanges() : validateBeforeLeave()) })
</script>

<template>
  <div class="flex flex-col gap-4">

    <!-- Заголовок + кнопки -->
    <div class="sticky-header-fill sticky top-0 z-10 pb-2 bg-gray-50 border-b border-gray-200 flex items-center justify-between flex-wrap gap-2">
      <B24Button label="Назад" color="air-secondary" @click="emit('back')" />
      <span class="text-2xl font-bold flex-1 text-center">Замок</span>
      <B24Button label="Далее" color="air-secondary" :disabled="pendingSelectionSaves > 0 || !isOptionPresence(presence) || (showCustomerLockNote && !customerLockNote.trim())" @click="next" />
    </div>

    <div class="flex flex-col gap-6" style="padding-inline: 4px;">

      <!-- Есть / Нет замок -->
      <div>
        <div class="option-grid wicket-choice-group">
          <label v-for="option in presenceOptions" :key="option.value" class="lock-card">
            <input v-model="presence" name="lock-presence" type="radio" :value="option.value" class="sr-only" :disabled="pendingSelectionSaves > 0" @change="onSelectionChange" />
            <div class="card-content">
              <span class="block text-sm font-semibold text-center">{{ option.label }}</span>
            </div>
          </label>
        </div>
        <p v-if="presenceError" class="text-red-500 text-sm" role="alert">{{ presenceError }}</p>
      </div>

      <!-- Детали замка (только если Есть) -->
      <template v-if="showLockDetails">

        <!-- Кто предоставляет замок -->
        <div>
          <div class="option-grid provider-grid wicket-choice-group">
            <label v-for="opt in providesOptions" :key="opt.value" class="lock-card">
              <input v-model="providesLock" name="providesLock" type="radio" :value="opt.value" class="sr-only" :disabled="pendingSelectionSaves > 0" @change="onSelectionChange" />
              <div class="card-content">
                <span class="block text-sm font-semibold text-center">{{ opt.label }}</span>
              </div>
            </label>
          </div>
        </div>

        <div v-if="showCustomerLockNote" class="space-y-2">
          <label for="customerLockNote" class="block text-sm font-semibold wicket-field-heading">Примечание</label>
          <textarea
            id="customerLockNote"
            :placeholder="providesLock === 'special' ? 'Опишите особую конфигурацию замка и требования к монтажу' : 'Укажите модель замка заказчика и особенности установки'"
            v-model="customerLockNote"
            required
            :aria-invalid="!customerLockNote.trim()"
            @input="noteError = ''"
            :disabled="pendingSelectionSaves > 0"
            rows="5"
            maxlength="1000"
            class="block w-full rounded border border-gray-300 bg-white px-3 py-2 aria-invalid:border-red-500"
          />
          <p v-if="noteError || !customerLockNote.trim()" role="alert" class="text-sm text-red-500">{{ noteError || 'Заполните примечание к замку' }}</p>
        </div>

      </template>

    </div>
  </div>
</template>

<style scoped>
.option-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 12px;
  padding: 4px;
}

@media (min-width: 640px) {
  .option-grid {
    grid-template-columns: repeat(2, 1fr);
    min-width: 350px;
    max-width: 600px;
    margin-inline: auto;
  }

  .provider-grid {
    grid-template-columns: repeat(3, 1fr);
    max-width: 900px;
  }
}

.lock-card {
  cursor: pointer;
  border: 2px solid #e5e7eb;
  border-radius: 12px;
  overflow: hidden;
  background: #fff;
  transition: border-color 0.15s ease, box-shadow 0.15s ease, background 0.15s ease;
}

.lock-card:hover {
  border-color: #93c5fd;
}

.lock-card:has(input[type="radio"]:checked) {
  border-color: #3b82f6;
  box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.15);
  background: #eff6ff;
}

.card-content {
  padding: 12px;
}
</style>
