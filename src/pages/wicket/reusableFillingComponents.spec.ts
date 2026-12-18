import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import Priming from '../../components/wicket/Priming.vue'
import T3FenceFacadeLaying from '../../components/wicket/type3/T3FenceFacadeLaying.vue'
import T3FenceFacadeEdge from '../../components/wicket/type3/T3FenceFacadeEdge.vue'
import T3FenceYardEdge from '../../components/wicket/type3/T3FenceYardEdge.vue'
import T6ZhalyuziFacade from '../../components/wicket/type6/T6ZhalyuziFacade.vue'
import type9 from './Type9.vue?raw'
import type10 from './Type10.vue?raw'
import type11 from './Type11.vue?raw'
import sidingYard from '../../components/wicket/type1/SidingYard.vue?raw'
import profnastilYard from '../../components/wicket/type1/ProfnastilYard.vue?raw'

describe('reusable filling components', () => {
  it.each([
    ['type 9', type9],
    ['type 10', type10],
    ['type 11', type11],
  ])('reuses the color-aware profnastil component in %s', (_type, source) => {
    expect(source).toContain("components/wicket/type1/ProfnastilFacade.vue")
  })

  it.each([
    ['siding yard', sidingYard],
    ['profnastil yard', profnastilYard],
  ])('exposes required-color validation to wizard navigation for %s', (_type, source) => {
    expect(source).toContain('defineExpose({ validateBeforeLeave:')
    expect(source).toContain('createStepLeaveAttempt(')
  })

  it.each([
    ['priming', Priming, 'Painting'],
    ['fence laying', T3FenceFacadeLaying, 'T3FenceLaying'],
    ['facade fence edge', T3FenceFacadeEdge, 'T3FenceEdge'],
    ['yard fence edge', T3FenceYardEdge, 'T3FenceEdge'],
    ['louver facade', T6ZhalyuziFacade, 'T6ZhalyuziStep'],
  ] as const)('forwards navigation direction for %s', async (_title, step, child) => {
    const validate = vi.fn((direction?: 'back' | 'forward') => direction !== 'forward')
    const stub = defineComponent({
      setup(_, { expose }) {
        expose({ validateBeforeLeave: validate })
        return () => null
      },
    })
    const wrapper = mount(step, { global: { stubs: { [child]: stub } } })
    expect(await wrapper.vm.validateBeforeLeave('back')).toBe(true)
    expect(await wrapper.vm.validateBeforeLeave('forward')).toBe(false)
    expect(validate.mock.calls).toEqual([['back'], ['forward']])
    wrapper.unmount()
  })
})
