import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { expect, it, vi } from 'vitest'
import MaterialFilterMenu from './MaterialFilterMenu.vue'

vi.mock('../../../app/api/wicket', () => ({
  getFilterOptions: vi.fn(async () => ({
    sidingForm: [{ id: '01', name: 'Переименованная форма' }, { id: 2, name: 'Другая форма' }],
  })),
}))

it('loads options on open, selects multiple stable IDs and clears them', async () => {
  const B24SelectMenu = defineComponent({
    props: { items: Array, multiple: Boolean, modelValue: Array, valueKey: String, b24ui: Object },
    emits: ['update:open', 'update:modelValue'],
    template: '<div><slot/><slot name="content-top"/></div>',
  })
  const wrapper = mount(MaterialFilterMenu, {
    props: { label: 'Форма сайдинга', url: '/api/filter', dataKey: 'sidingForm', modelValue: [] },
    global: { stubs: { B24SelectMenu, SelectMenu: B24SelectMenu } },
  })
  const menu = wrapper.getComponent(B24SelectMenu)
  expect(menu.props('multiple')).toBe(true)
  expect(menu.props('b24ui')?.content).toContain('z-[1100]')
  expect(menu.props('b24ui')?.content).toContain('w-[var(--reka-combobox-trigger-width)]')
  expect(menu.props('b24ui')?.viewport).toBe('w-full')
  expect(menu.props('items')).toEqual([])
  menu.vm.$emit('update:open', true)
  await flushPromises()
  expect(menu.props('valueKey')).toBe('id')
  expect(menu.props('items')).toEqual([
    { id: '01', name: 'Переименованная форма' },
    { id: '2', name: 'Другая форма' },
  ])
  menu.vm.$emit('update:modelValue', ['01', '2'])
  expect(wrapper.emitted('update:modelValue')).toEqual([[['01', '2']]])
  await wrapper.setProps({ modelValue: ['01', '2'] })
  await wrapper.get('[data-testid="filter-reset"]').trigger('click')
  expect(wrapper.emitted('update:modelValue')?.[1]).toEqual([[]])
})

it('formats width labels while sending the original numeric filter values', async () => {
  const B24SelectMenu = defineComponent({
    props: { items: Array },
    emits: ['update:open', 'update:modelValue'],
    template: '<div><slot /></div>',
  })
  const { getFilterOptions } = await import('../../../app/api/wicket')
  vi.mocked(getFilterOptions).mockResolvedValueOnce({ width: [{ id: '1080.5', name: '1080.5' }] })
  const wrapper = mount(MaterialFilterMenu, {
    props: { label: 'Ширина', url: '/api/filter', dataKey: 'width', modelValue: [] },
    global: { stubs: { B24SelectMenu, SelectMenu: B24SelectMenu } },
  })
  const menu = wrapper.getComponent(B24SelectMenu)
  menu.vm.$emit('update:open', true)
  await flushPromises()
  expect(menu.props('items')).toEqual([{ id: '1080.5', name: '1081' }])
  menu.vm.$emit('update:modelValue', ['1080.5'])
  expect(wrapper.emitted('update:modelValue')).toEqual([[['1080.5']]])
})
