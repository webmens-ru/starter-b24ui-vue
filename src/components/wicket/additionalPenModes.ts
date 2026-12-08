import type { CalcBlock } from '../../stores/wicket/types'

export type AdditionalPenMode = 'standard' | 'custom' | 'customer' | 'none'

export const ADDITIONAL_PEN_MODES: readonly { value: AdditionalPenMode; label: string }[] = [
  { value: 'standard', label: 'Ручка изготовителя стандартная' },
  { value: 'custom', label: 'Ручка изготовителя нестандартная' },
  { value: 'customer', label: 'Ручка заказчика' },
  { value: 'none', label: 'Не требуется' },
]

export function parseAdditionalPenMode(value: unknown): AdditionalPenMode | null {
  return ADDITIONAL_PEN_MODES.find(option => option.value === value)?.value ?? null
}

export function additionalPenModeLabel(mode: AdditionalPenMode | null): string {
  return ADDITIONAL_PEN_MODES.find(option => option.value === mode)?.label ?? ''
}

export function additionalPenModeHasNote(mode: AdditionalPenMode | null): boolean {
  return mode === 'custom' || mode === 'customer'
}

interface AdditionalPenSideSummary {
  side: 'street' | 'yard'
  mode: AdditionalPenMode | null
  id: number | null
  marking: string
  color: string
  note: string
}

export function appendAdditionalPenSideSummary(
  params: CalcBlock['params'],
  { side, mode, id, marking, color, note }: AdditionalPenSideSummary,
): void {
  const location = side === 'street' ? 'с улицы' : 'со двора'
  if (mode === null) {
    params.push({ paramCode: `${side}PenModel`, name: `Ручка ${location}`, value: id === null ? 'Не требуется' : marking })
    if (id !== null) params.push({ paramCode: `${side}PenColor`, name: `Цвет ручки ${location}`, value: color })
    return
  }

  params.push({ paramCode: `${side}PenMode`, name: `Тип ручки ${location}`, value: additionalPenModeLabel(mode) })
  if (mode === 'standard' && id !== null) {
    params.push(
      { paramCode: `${side}PenModel`, name: `Ручка ${location}`, value: marking },
      { paramCode: `${side}PenColor`, name: `Цвет ручки ${location}`, value: color },
    )
  }
  if (additionalPenModeHasNote(mode) && note.trim()) {
    params.push({ paramCode: `${side}PenNote`, name: `Примечание к ручке ${location}`, value: note })
  }
}
