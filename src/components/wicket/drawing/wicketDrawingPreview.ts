import { computed, inject, isRef, onScopeDispose, provide, shallowReactive, type InjectionKey, type Ref } from 'vue'
import { useCalculation } from '../../../composables/useCalculation'

type Calculation = ReturnType<typeof useCalculation>
type PreviewValues = {
  [Key in keyof Calculation]?: Calculation[Key] extends Ref<infer Value> ? Value : never
}
type PreviewReader = () => PreviewValues

const previewKey: InjectionKey<Set<PreviewReader>> = Symbol('wicketDrawingPreview')

export function provideWicketDrawingPreview(): void {
  provide(previewKey, shallowReactive(new Set<PreviewReader>()))
}

export function useWicketDrawingPreview(read: PreviewReader): void {
  const readers = inject(previewKey, null)
  if (readers) {
    readers.add(read)
    onScopeDispose(() => readers.delete(read))
  }
}

export function useWicketDrawingCalculation(): Calculation {
  const calculation = useCalculation()
  const readers = inject(previewKey, null)
  if (!readers) return calculation

  const values = computed(() => Object.assign({}, ...Array.from(readers, read => read())) as PreviewValues)
  const refs = new Map<PropertyKey, Ref>()
  return new Proxy(calculation, {
    get(target, key, receiver) {
      const field = Reflect.get(target, key, receiver)
      if (!isRef(field)) return field
      if (!refs.has(key)) {
        const name = key as keyof PreviewValues
        refs.set(key, computed(() => Object.prototype.hasOwnProperty.call(values.value, name) ? values.value[name] : field.value))
      }
      return refs.get(key)
    },
  })
}
