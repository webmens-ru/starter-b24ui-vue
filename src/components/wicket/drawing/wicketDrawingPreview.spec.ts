import { mount } from '@vue/test-utils'
import { defineComponent, h, nextTick, ref } from 'vue'
import { expect, it, vi } from 'vitest'
import { provideWicketDrawingPreview, useWicketDrawingCalculation, useWicketDrawingPreview } from './wicketDrawingPreview'

const confirmed = vi.hoisted(() => ({ widthProyema: {} as { value: string } }))
vi.mock('../../../composables/useCalculation', () => ({ useCalculation: () => confirmed }))

it('renders local dimensions as the step changes and falls back on leaving the step', async () => {
  confirmed.widthProyema = ref('800')
  const width = ref('800')
  const stepOpen = ref(true)
  const Step = defineComponent({
    setup() {
      useWicketDrawingPreview(() => ({ widthProyema: width.value }))
      return () => null
    },
  })
  const Drawing = defineComponent({
    setup() {
      const { widthProyema } = useWicketDrawingCalculation()
      return () => h('svg', [h('rect', { width: widthProyema.value })])
    },
  })
  const wizard = mount(defineComponent({
    setup() {
      provideWicketDrawingPreview()
      return () => [stepOpen.value ? h(Step) : null, h(Drawing)]
    },
  }))

  width.value = '900'
  await nextTick()
  expect(wizard.get('rect').attributes('width')).toBe('900')
  expect(confirmed.widthProyema.value).toBe('800')

  width.value = ''
  await nextTick()
  expect(wizard.get('rect').attributes('width')).toBe('')

  stepOpen.value = false
  await nextTick()
  expect(wizard.get('rect').attributes('width')).toBe('800')
})
