import { nextTick, ref, defineComponent } from 'vue'
import { mount, flushPromises, DOMWrapper } from '@vue/test-utils'
import b24UiPlugin from '@bitrix24/b24ui-nuxt/vue-plugin'
import { describe, expect, it } from 'vitest'
import PaintCatalogTable from './PaintCatalogTable.vue'
import type { PaintItem } from '../../../app/api/wicket.types'
const paints: PaintItem[] = [1, 2].map(id => ({ id, name: `Paint ${id}`, paintCategoryId: id, paintCategoryName: 'Category', isFixedColor: true, requiresColorNote: false, isCustomerSupplied: false, paintTypeId: id, paintTypeName: `Type ${id}`, consumptionRate: 100, priceM2: id === 1 ? 123 : null, primers: [], colors: [91, 92].map(id => ({id, name: `Color ${id}`, hex: '#112233', image: null})) }))
const selectStub = { props: ['modelValue', 'items', 'disabled'], template: `<select :value="modelValue" :disabled="disabled" @change="$emit('update:modelValue', $event.target.value)"><option v-for="item in items" :value="item.id">{{ item.label }}</option></select>` }
const stubbed = { global: { stubs: { B24SelectMenu: selectStub, SelectMenu: selectStub } } }
describe('paint catalog table', () => {
 it('filters by type ID and partial color text without changing selection', async () => {
  const w = mount(PaintCatalogTable, { ...stubbed, props: { paints, paintId: 1, colorId: 91 } })
  expect(w.findAll('tbody tr')).toHaveLength(4)
  expect(w.text()).toContain('123')
  await w.get('[data-testid="paint-type-filter"]').setValue('2')
  await w.get('[data-testid="paint-color-filter"]').setValue('92')
  expect(w.findAll('tbody tr')).toHaveLength(1)
  expect(w.get('tbody').text()).toContain('Type 2')
  expect(w.emitted('select')).toBeUndefined()
  await w.get('tbody [data-paint-row]').trigger('click')
  expect(w.emitted('select')).toBeUndefined()
 })
 it('selects one paint/color pair through an explicit checkbox without duplicate row events', async () => {
  const w = mount(PaintCatalogTable, { ...stubbed, props: { paints, paintId: 1, colorId: 91 } })
  expect(w.findAll('input[type="checkbox"]')).toHaveLength(4)
  expect(w.findAll<HTMLInputElement>('input[type="checkbox"]').filter(input => input.element.checked)).toHaveLength(1)
  const next = w.get<HTMLInputElement>('[data-paint-checkbox="2:92"]')
  await next.trigger('click')
  expect(w.emitted('select')).toEqual([[2, 92]])
  await w.setProps({ paintId: 2, colorId: 92 })
  expect(next.element.checked).toBe(true)
  expect(w.get<HTMLInputElement>('[data-paint-checkbox="1:91"]').element.checked).toBe(false)
  await next.trigger('click')
  expect(next.element.checked).toBe(true)
  expect(w.emitted('select')).toEqual([[2, 92], [2, 92]])
  await w.setProps({ disabled: true })
  expect(next.element.disabled).toBe(true)
  await next.trigger('click')
  expect(w.emitted('select')).toHaveLength(2)
  w.unmount()
 })
 it('preserves FK selection when labels change and blocks selection while saving', async () => {
  const w = mount(PaintCatalogTable, { ...stubbed, props: { paints, paintId: 2, colorId: 92, disabled: true } })
  await w.setProps({ paints: paints.map(p => ({...p, name: 'Renamed', paintTypeName: 'Renamed type', colors: p.colors.map(c => ({...c, name: 'Renamed color'}))})) })
  expect(w.get<HTMLInputElement>('[data-paint-checkbox="2:92"]').element.checked).toBe(true)
  await w.get('[data-paint-checkbox="2:92"]').trigger('click')
  expect(w.emitted('select')).toBeUndefined()
  expect(w.get<HTMLSelectElement>('[data-testid="paint-type-filter"]').element.disabled).toBe(true)
 })
})

it('filters table immediately by partial color text without changing the saved selection', async () => {
 const options = paints.map(paint => ({ ...paint, colors: [
  { id: 91, name: 'RAL 1000', label: 'RAL 1000 - Зелёно-бежевый', hex: '#112233', image: null },
  { id: 92, name: 'RAL 1001', label: 'RAL 1001 - Бежевый', hex: '#112233', image: null },
  { id: 93, name: 'RAL 9003', label: 'RAL 9003 - White', hex: '#ffffff', image: null },
 ] }))
 const w = mount(PaintCatalogTable, { ...stubbed, props: { paints: options, paintId: 1, colorId: 93 } })
 const input = w.get<HTMLInputElement>('input[data-testid="paint-color-filter"]')
 await input.setValue('  бЕж ')
 expect(w.findAll('tbody tr')).toHaveLength(4)
 expect(w.get('tbody').text()).not.toContain('White')
 expect(w.emitted('select')).toBeUndefined()
 await w.get('[data-testid="paint-type-filter"]').setValue('2')
 expect(w.findAll('tbody tr')).toHaveLength(2)
 await input.setValue('1001')
 expect(w.findAll('tbody tr')).toHaveLength(1)
 await input.setValue('not found')
 expect(w.findAll('tbody tr')).toHaveLength(0)
 expect(w.get('[role="status"]').text()).toContain('Нет красок')
 await input.setValue('')
 expect(w.findAll('tbody tr')).toHaveLength(3)
 await w.get('[data-testid="paint-type-filter"]').setValue('all')
 expect(w.get<HTMLInputElement>('[data-paint-checkbox="1:93"]').element.checked).toBe(true)
 expect(w.emitted('select')).toBeUndefined()
 w.unmount()
})

it('retains searchable type selection alongside the live color query', async () => {
 const w = mount(PaintCatalogTable, { props: { paints, paintId: 1, colorId: 91 }, attachTo: document.body, global: { plugins: [b24UiPlugin] } })
 await w.get('input[data-testid="paint-color-filter"]').setValue('92')
 expect(w.findAll('tbody tr')).toHaveLength(2)
 await w.get('[data-testid="paint-type-filter"]').trigger('click'); await flushPromises()
 const popup = new DOMWrapper(document.body)
 await popup.get('input[placeholder="\u041f\u043e\u0438\u0441\u043a \u0442\u0438\u043f\u0430 \u043a\u0440\u0430\u0441\u043a\u0438"]').setValue('Type 2'); await flushPromises()
 expect(popup.findAll('[role="option"]').map(option => option.text())).toEqual(['Type 2'])
 await popup.get('[role="option"]').trigger('click'); await flushPromises()
 expect(w.findAll('tbody tr')).toHaveLength(1)
 expect(w.get('tbody').text()).toContain('Type 2')
 expect(w.emitted('select')).toBeUndefined()
 w.unmount()
})

const sortablePaints: PaintItem[] = [
 { ...paints[0]!, id: 7, paintTypeName: 'Эмаль', priceM2: 180, colors: [{ ...paints[0]!.colors[0]!, id: 103, name: 'RAL 10010' }] },
 { ...paints[0]!, id: 8, paintTypeName: 'Порошковая', priceM2: 20, colors: [{ ...paints[0]!.colors[0]!, id: 101, name: 'RAL 1002' }] },
 { ...paints[0]!, id: 9, paintTypeName: 'Эмаль', priceM2: 162, colors: [{ ...paints[0]!.colors[0]!, id: 102, name: 'RAL 1001' }] },
 { ...paints[0]!, id: 10, paintTypeName: 'Эмаль', priceM2: null, colors: [{ ...paints[0]!.colors[0]!, id: 104, name: 'RAL 9003' }] },
 { ...paints[0]!, id: 11, paintTypeName: 'Эмаль', priceM2: 0, colors: [{ ...paints[0]!.colors[0]!, id: 105, name: 'RAL 1003' }] },
]
it.each([
 ['type', [8, 7, 9, 10, 11], [7, 9, 10, 11, 8]],
 ['color', [9, 8, 11, 10, 7], [7, 10, 11, 8, 9]],
 ['price', [11, 8, 9, 7, 10], [7, 9, 8, 11, 10]],
] as const)('sorts %s both ways without changing selected IDs or catalog data', async (column, ascending, descending) => {
 const w = mount(PaintCatalogTable, { ...stubbed, props: { paints: sortablePaints, paintId: 9, colorId: 102 } })
 const order = () => w.findAll('[data-paint-checkbox]').map(input => Number(input.attributes('data-paint-checkbox')!.split(':')[0]))
 await w.get(`[data-paint-sort="${column}"]`).trigger('click')
 expect(order()).toEqual(ascending)
 expect(w.get(`[data-paint-sort="${column}"]`).element.closest('th')?.getAttribute('aria-sort')).toBe('ascending')
 await w.get(`[data-paint-sort="${column}"]`).trigger('click')
 expect(order()).toEqual(descending)
 expect(w.get(`[data-paint-sort="${column}"]`).element.closest('th')?.getAttribute('aria-sort')).toBe('descending')
 expect(w.get<HTMLInputElement>('[data-paint-checkbox="9:102"]').element.checked).toBe(true)
 expect(sortablePaints.map(paint => paint.id)).toEqual([7, 8, 9, 10, 11])
 expect(w.emitted('select')).toBeUndefined()
 w.unmount()
})
it('combines sorting with live color filtering and switches columns back to ascending', async () => {
 const w = mount(PaintCatalogTable, { ...stubbed, props: { paints: sortablePaints, paintId: 9, colorId: 102 } })
 await w.get('[data-paint-sort="price"]').trigger('click')
 await w.get('[data-paint-sort="price"]').trigger('click')
 await w.get('[data-testid="paint-color-filter"]').setValue('100')
 expect(w.findAll('tbody tr')).toHaveLength(4)
 await w.get('[data-paint-sort="color"]').trigger('click')
 expect(w.get('[data-paint-sort="color"]').element.closest('th')?.getAttribute('aria-sort')).toBe('ascending')
 expect(w.get('[data-paint-sort="price"]').element.closest('th')?.getAttribute('aria-sort')).toBe('none')
 expect(w.findAll('[data-paint-checkbox]').map(input => input.attributes('data-paint-checkbox'))).toEqual(['9:102', '8:101', '11:105', '7:103'])
 expect(w.emitted('select')).toBeUndefined()
 w.unmount()
})

 it('shows linked paint category below the type and preserves selection after category rename', async () => {
  const options = paints.map((p, i) => ({ ...p, name: 'Грунт-эмаль', paintCategoryName: i === 0 ? 'Стандарт' : 'Не стандарт' }))
  const w = mount(PaintCatalogTable, { ...stubbed, props: { paints: options, paintId: 2, colorId: 92 } })
  expect(w.get('[data-paint-row="1:91"] .text-gray-500').text()).toBe('Стандарт')
  expect(w.get('[data-paint-row="2:92"] .text-gray-500').text()).toBe('Не стандарт')
  await w.setProps({ paints: options.map(p => ({ ...p, paintCategoryName: 'Новая категория' })) })
  expect(w.get('[data-paint-row="2:92"] .text-gray-500').text()).toBe('Новая категория')
  expect(w.get<HTMLInputElement>('[data-paint-checkbox="2:92"]').element.checked).toBe(true)
  expect(w.emitted('select')).toBeUndefined()
  w.unmount()
 })

it('keeps native checkbox checked when the parent immediately accepts selection', async () => {
 const paintId = ref<number | null>(null)
 const colorId = ref<number | null>(null)
 const host = defineComponent({
  components: { PaintCatalogTable },
  setup: () => ({ paints, paintId, colorId, accept: (p: number, c: number) => { paintId.value = p; colorId.value = c } }),
  template: '<PaintCatalogTable :paints="paints" :paint-id="paintId" :color-id="colorId" @select="accept" />',
 })
 const w = mount(host, { ...stubbed, attachTo: document.body })
 const checkbox = w.get<HTMLInputElement>('[data-paint-checkbox="2:92"]')
 const click = new MouseEvent('click', { bubbles: true, cancelable: true })
 checkbox.element.dispatchEvent(click)
 await nextTick()
 // Cancelled native activation can revert checked after Vue flush in browsers.
 expect(click.defaultPrevented).toBe(false)
 expect(checkbox.element.checked).toBe(true)
 expect(checkbox.element.closest('tr')?.classList.contains('selected')).toBe(true)
 checkbox.element.click()
 await nextTick()
 expect(checkbox.element.checked).toBe(true)
 const row = w.get('[data-paint-row="1:91"]')
 await row.trigger('click')
 expect(checkbox.element.checked).toBe(true)
 const other = w.get<HTMLInputElement>('[data-paint-checkbox="1:91"]')
 expect(other.element.checked).toBe(false)
 await other.trigger('click')
 expect(other.element.checked).toBe(true)
 expect(checkbox.element.checked).toBe(false)
 w.unmount()
})
