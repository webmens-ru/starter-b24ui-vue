import { shallowRef } from 'vue'
import api from './api'

export const fillingMaterialGroupCodes = ['siding', 'profnastil', 'fence', 'lamella', 'spSiding', 'louver', 'sheet'] as const
export type FillingMaterialGroup = typeof fillingMaterialGroupCodes[number]
export type FillingMaterialGroupSelection = FillingMaterialGroup | '' | null
export type FillingSide = 'facade' | 'yard'

const labels: Record<FillingMaterialGroup, string> = {
  siding: 'Сайдинг', profnastil: 'Профнастил', fence: 'Штакетник', lamella: 'Ламель',
  spSiding: 'SP сайдинг', louver: 'Жалюзи', sheet: 'Лист',
}

const directoryLabels = shallowRef(new Map<FillingMaterialGroup, string>())
let loadVersion = 0

export async function loadFillingMaterialGroupLabels(): Promise<void> {
  const version = ++loadVersion
  const next = new Map<FillingMaterialGroup, string>()
  try {
    const { data } = await api.get('/api/dict/filling-material-type/get-list', { timeout: 4000 })
    const items: unknown = data?.data?.items
    if (Array.isArray(items)) {
      for (const item of items) {
        if (isFillingMaterialGroup(item?.code) && typeof item.title === 'string' && item.title.trim()) {
          next.set(item.code, item.title)
        }
      }
    }
  } catch {
    // Default labels keep the wizard usable when the directory is unavailable.
  }
  if (version === loadVersion) directoryLabels.value = next
}

export function isFillingMaterialGroup(value: unknown): value is FillingMaterialGroup {
  return typeof value === 'string' && fillingMaterialGroupCodes.some(code => code === value)
}

export function fillingMaterialGroupLabel(value: unknown): string {
  return isFillingMaterialGroup(value) ? (directoryLabels.value.get(value) ?? labels[value]) : ''
}

export function fillingMaterialGroupOptions(codes: readonly FillingMaterialGroup[]) {
  return codes.map(value => ({ value, label: fillingMaterialGroupLabel(value) }))
}

export function hasInvalidFillingGroupSelection(facade: unknown, yard: unknown): boolean {
  return [facade, yard].some(value => value !== null && value !== undefined && !isFillingMaterialGroup(value))
}
