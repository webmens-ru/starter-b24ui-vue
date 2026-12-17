import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { defineComponent, h, ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { recalculate } from '../../../app/api/wicket'
import { useCalculation } from '../../../composables/useCalculation'
import api from '../../../app/api/wicket.ts?raw'
import facade from './T2ProfnastilFacade.vue?raw'
import form from './T2ProfnastilForm.vue?raw'
import yard from './T2ProfnastilYard.vue?raw'
import T2ProfnastilFacade from './T2ProfnastilFacade.vue'
import T2ProfnastilYard from './T2ProfnastilYard.vue'

vi.mock('../../../app/api/wicket', async importOriginal => ({
  ...(await importOriginal<typeof import('../../../app/api/wicket')>()),
  recalculate: vi.fn().mockResolvedValue({ priceDealer: 10, priceRetail: 20 }),
}))

const formValidate = vi.fn<() => Promise<boolean>>()
const formValid = ref(true)
const FormStub = defineComponent({
  setup(_props, { expose }) {
    expose({ validate: formValidate, valid: formValid })
    return () => h('div')
  },
})

function mountPage(component: typeof T2ProfnastilFacade | typeof T2ProfnastilYard) {
  return mount(component, {
    global: {
      stubs: {
        T2ProfnastilForm: FormStub,
        B24Button: { props: ['label'], template: '<button @click="$emit(\'click\')">{{ label }}</button>' },
        Button: { props: ['label'], template: '<button @click="$emit(\'click\')">{{ label }}</button>' },
      },
    },
  })
}

async function validateBeforeLeave(wrapper: VueWrapper): Promise<boolean> {
  return await (wrapper.vm as unknown as { validateBeforeLeave: () => Promise<boolean> }).validateBeforeLeave()
}

function nextButton(wrapper: VueWrapper) {
  const button = wrapper.findAll('button').find(candidate => candidate.text() === 'Далее')
  if (!button) throw new Error('Кнопка «Далее» не найдена')
  return button
}

describe('Type 2 profnastil leave guards', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    const calc = useCalculation()
    calc.reset()
    calc.orderId.value = 42
    calc.number.value = 42
    calc.productRowId.value = 7
    calc.modelId.value = '2'
    formValidate.mockReset()
    formValid.value = true
    vi.mocked(recalculate).mockClear()
  })

  it.each([
    ['facade', T2ProfnastilFacade],
    ['yard', T2ProfnastilYard],
  ] as const)('%s rejects leave when the form rejects validation', async (_side, component) => {
    formValidate.mockResolvedValue(false)
    const wrapper = mountPage(component)

    expect(await validateBeforeLeave(wrapper)).toBe(false)
    expect(formValidate).toHaveBeenCalledTimes(1)
    expect(recalculate).not.toHaveBeenCalled()
  })

  it.each([
    ['facade', T2ProfnastilFacade],
    ['yard', T2ProfnastilYard],
  ] as const)('%s saves on valid leave without recalculating', async (_side, component) => {
    formValidate.mockResolvedValue(true)
    const wrapper = mountPage(component)

    expect(await validateBeforeLeave(wrapper)).toBe(true)
    expect(formValidate).toHaveBeenCalledTimes(1)
    expect(recalculate).not.toHaveBeenCalled()
  })

  it.each([
    ['facade', T2ProfnastilFacade],
    ['yard', T2ProfnastilYard],
  ] as const)('%s blocks invalid Next before recalculation', async (_side, component) => {
    formValidate.mockResolvedValue(false)
    formValid.value = false
    const wrapper = mountPage(component)
    useCalculation().priceRetail.value = 100

    expect(nextButton(wrapper).attributes('disabled')).toBeDefined()
    await nextButton(wrapper).trigger('click')
    await flushPromises()
    expect(formValidate).not.toHaveBeenCalled()
    expect(recalculate).not.toHaveBeenCalled()
    expect(wrapper.emitted('next')).toBeUndefined()
  })

  it.each([
    ['facade', T2ProfnastilFacade],
    ['yard', T2ProfnastilYard],
  ] as const)('%s serializes double Next and guard during the save', async (_side, component) => {
    let finishSave!: (allowed: boolean) => void
    formValidate.mockImplementationOnce(() => new Promise(resolve => { finishSave = resolve }))
    const wrapper = mountPage(component)
    const calc = useCalculation()
    calc.priceRetail.value = 0

    await nextButton(wrapper).trigger('click')
    await nextButton(wrapper).trigger('click')
    expect(await validateBeforeLeave(wrapper)).toBe(false)
    expect(formValidate).toHaveBeenCalledTimes(1)
    expect(wrapper.emitted('next')).toBeUndefined()

    finishSave(true)
    await flushPromises()
    expect(wrapper.emitted('next')).toHaveLength(1)
  })

  it.each([
    ['facade', T2ProfnastilFacade],
    ['yard', T2ProfnastilYard],
  ] as const)('%s advances after saving even when an earlier price exists and the other side is incomplete', async (_side, component) => {
    formValidate.mockResolvedValue(true)
    vi.mocked(recalculate).mockImplementationOnce(() => new Promise(() => {}))
    const wrapper = mountPage(component)
    const calc = useCalculation()
    calc.priceRetail.value = 100
    calc.fillSide.value = 2
    calc.idFacade.value = 1
    calc.idYard.value = ''

    await flushPromises()
    expect(nextButton(wrapper).attributes('disabled')).toBeUndefined()
    await nextButton(wrapper).trigger('click')
    await flushPromises()
    expect(formValidate).toHaveBeenCalledTimes(1)
    expect(recalculate).not.toHaveBeenCalled()
    expect(wrapper.emitted('next')).toHaveLength(1)
    wrapper.unmount()
  })
})

describe('Type 2 profnastil pages', () => {


  it('replaces the facade table with the dependent form', () => {
    expect(facade).toContain('<T2ProfnastilForm ref="formRef" side="facade" table-mode />')
    expect(facade).not.toContain('<table')
    expect(facade).not.toContain('Толщина листа')
  })

  it('uses an independent form for the yard', () => {
    expect(yard).toContain('<T2ProfnastilForm ref="formRef" side="yard" table-mode />')
    expect(yard).not.toContain('<table')
    expect(yard).not.toContain('Толщина листа')
  })

  it('uses the page background and fills the available width', () => {
    expect(form).toContain('class="profnastil-form"')
    expect(form).toContain('grid-template-columns: repeat(2, minmax(0, 1fr))')
    expect(form).not.toContain('bg-white')
    expect(form).not.toContain('shadow-sm')
    expect(form).not.toContain('max-w-2xl')
  })







  it('reloads colors for the selected coating', () => {
    expect(api).toContain('typeOfCoatingId?: number')
    expect(api).toContain('typeOfCoatingId: typeOfCoatingId ?? null')
    expect(form).toContain('await load(profile.value, coating.value)')
    expect(form).toContain('getPrintechSelectItems')
  })
})
