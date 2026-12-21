import { defineComponent } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, expect, it, vi } from 'vitest'
import { useCalculation } from '../../composables/useCalculation'
import { getCoverStrips, saveWicketData } from '../../app/api/wicket'
import CoverStrip from './CoverStrip.vue'

vi.mock('../../app/api/wicket', async original => ({ ...await original<typeof import('../../app/api/wicket')>(), getCoverStrips: vi.fn(), saveWicketData: vi.fn(async () => ({ lockVersion: 1 })), recalculate: vi.fn() }))
const item = (materialItemId: number, colors = [2, 3]) => ({ materialItemId, name: `Материал ${materialItemId}`, article: '', price: 10, attributes: {}, orderParameters: [{ attributeId: 5, code: 'color', name: 'Переименованный цвет', dataType: 'color', required: true, values: colors.map(id => ({ id, label: `Цвет ${id}` })) }] })
const ButtonStub = defineComponent({ props: ['label'], template: '<button>{{ label }}</button>' })
const SelectStub = defineComponent({ props: ['modelValue', 'items', 'placeholder'], emits: ['update:modelValue'], template: `<select :value="modelValue ?? ''" @change="$emit('update:modelValue', Number($event.target.value) || undefined)"><option value="">{{ placeholder }}</option><option v-for="item in items" :key="item.id" :value="item.id">{{ item.label }}</option></select>` })
const DropdownMenuStub = defineComponent({
  props: ['items'],
  template: '<div><slot /><button v-for="item in items.flat().filter(item => item.type !== &quot;separator&quot;)" :key="item.label" @click="item.onSelect()">{{ item.label }}</button></div>',
})
const mountCoverStrip = () => mount(CoverStrip, { global: { stubs: {
  B24Button: ButtonStub, Button: ButtonStub, B24DropdownMenu: DropdownMenuStub, DropdownMenu: DropdownMenuStub, B24SelectMenu: SelectStub, SelectMenu: SelectStub,
} } })
const setup = async () => { const wrapper = mountCoverStrip(); await flushPromises(); return wrapper }
const click = async (wrapper: ReturnType<typeof mount>, text: string) => { await wrapper.findAll('button').find(b => b.text() === text)!.trigger('click'); await flushPromises() }
beforeEach(() => {
    sessionStorage.clear(); setActivePinia(createPinia()); vi.clearAllMocks(); vi.mocked(getCoverStrips).mockResolvedValue({ items: [item(10), item(11, [4])] }); vi.mocked(saveWicketData).mockResolvedValue({ lockVersion: 1 }); const calc = useCalculation(); calc.orderId.value = 1; calc.productRowId.value = 2; calc.modelId.value = '1' })
it('starts with an empty table and limits additions to four rows', async () => {
  const wrapper = await setup()
  expect(wrapper.get('thead').text()).toContain('Наименование')
  expect(wrapper.get('table').text()).toContain('Нащельники не добавлены')
  for (let i = 0; i < 4; i++) {
    await click(wrapper, 'Добавить нащельник')
    await wrapper.findAll('[data-material]')[i]!.setValue('11')
    await click(wrapper, 'Сохранить')
  }
  expect(wrapper.findAll('[data-cover-strip-row]')).toHaveLength(4)
  expect(wrapper.findAll('button').find(button => button.text() === 'Добавить нащельник')?.attributes('disabled')).toBeDefined()
  expect(saveWicketData).toHaveBeenCalledTimes(4)
  await click(wrapper, 'Далее')
  expect(useCalculation().coverStrips.value).toHaveLength(4)
})
it('saves the row on the server and cancels later edits without saving', async () => {
  const wrapper = await setup()
  await click(wrapper, 'Добавить нащельник')
  await wrapper.get('[data-material]').setValue('11')
  await flushPromises()
  expect(saveWicketData).not.toHaveBeenCalled()
  await click(wrapper, 'Отмена')
  expect(wrapper.findAll('[data-cover-strip-row]')).toHaveLength(0)
  await click(wrapper, 'Добавить нащельник')
  await wrapper.get('[data-material]').setValue('11')
  await click(wrapper, 'Сохранить')
  const row = wrapper.get('[data-cover-strip-row]')
  expect(row.text()).toContain('Материал 11')
  await click(wrapper, 'Изменить')
  expect(row.get('[data-material]').isVisible()).toBe(true)
  expect(row.get('[data-color]').isVisible()).toBe(true)
  await row.get('[data-note]').setValue('Черновик')
  await click(wrapper, 'Отмена')
  expect(saveWicketData).toHaveBeenCalledTimes(1)
  expect(useCalculation().coverStrips.value[0]?.note).toBeUndefined()
  expect(row.text()).not.toContain('Черновик')
})
it('saves repeated pieces with independent colors, resets changed material, and auto selects singleton', async () => {
  const wrapper = await setup()
  await click(wrapper, 'Добавить нащельник'); await wrapper.find('[data-material]').setValue('10'); await wrapper.find('[data-color]').setValue('2'); await click(wrapper, 'Сохранить')
  await click(wrapper, 'Добавить нащельник'); await wrapper.findAll('[data-material]')[1]!.setValue('10'); await wrapper.findAll('[data-color]')[1]!.setValue('3'); await click(wrapper, 'Сохранить')
  await click(wrapper, 'Далее')
  expect(vi.mocked(saveWicketData).mock.lastCall?.[0].coverStrips).toEqual([{ materialItemId: 10, parameters: [{ attributeId: 5, colorId: 2 }] }, { materialItemId: 10, parameters: [{ attributeId: 5, colorId: 3 }] }])
  await wrapper.find('[data-material]').setValue('11'); await flushPromises()
  expect((wrapper.find('[data-color]').element as HTMLSelectElement).value).toBe('4')
  await wrapper.find('[data-material]').setValue('10'); await flushPromises()
  expect((wrapper.find('[data-color]').element as HTMLSelectElement).value).toBe('')
  await click(wrapper, 'Удалить'); await click(wrapper, 'Удалить'); await click(wrapper, 'Далее'); expect(vi.mocked(saveWicketData).mock.lastCall?.[0].coverStrips).toEqual([])
})
it('edits independent one-line notes on identical pieces and clears only the edited note', async () => {
  const calc = useCalculation()
  const piece = { materialItemId: 11, parameters: [{ attributeId: 5, colorId: 4 }] }
  calc.loadFromApi({ orderId: 1, productRowId: 2, modelId: '1', coverStrips: [
    { ...piece, note: 'Слева' }, { ...piece, note: 'Справа' },
  ], orders: [{ blockCode: 'coverStrips', blockName: 'Нащельники', params: [
    { paramCode: 'coverStrip1', name: 'Нащельник 1', value: 'Первый' },
    { paramCode: 'coverStripNote1', name: 'Примечание к нащельнику 1', value: 'Слева' },
    { paramCode: 'coverStrip2', name: 'Нащельник 2', value: 'Второй' },
    { paramCode: 'coverStripNote2', name: 'Примечание к нащельнику 2', value: 'Справа' },
  ] }] })
  expect(calc.coverStripDescriptions.value).toEqual(['Первый', 'Второй'])
  const wrapper = await setup()
  const notePreview = wrapper.get('[data-cover-strip-row] td:first-child [data-note-preview]')
  expect(notePreview.attributes('title')).toBe('Слева')
  expect(notePreview.classes()).toContain('text-gray-700')
  expect(wrapper.get('thead').text()).not.toContain('Примечание')
  const notes = wrapper.findAll<HTMLTextAreaElement>('textarea[data-note]')
  expect(notes.map(note => note.attributes('rows'))).toEqual(['1', '1'])
  expect(notes.map(note => note.element.value)).toEqual(['Слева', 'Справа'])
  await notes[0]!.setValue('  Над проёмом  ')
  await flushPromises()
  await click(wrapper, 'Далее')
  expect(vi.mocked(saveWicketData).mock.lastCall?.[0].coverStrips?.map(row => row.note)).toEqual(['Над проёмом', 'Справа'])
  expect(calc.data.value.find(block => block.blockCode === 'coverStrips')?.params).toContainEqual(
    expect.objectContaining({ paramCode: 'coverStripNote1', value: 'Над проёмом' }),
  )
  await wrapper.findAll('textarea[data-note]')[1]!.setValue('')
  await flushPromises()
  await click(wrapper, 'Далее')
  expect(vi.mocked(saveWicketData).mock.lastCall?.[0].coverStrips?.map(row => row.note)).toEqual(['Над проёмом', null])
})

it('keeps the editor open after an explicit save fails and retries the same row', async () => {
  vi.mocked(saveWicketData).mockRejectedValueOnce(new Error('offline'))
  const wrapper = await setup()
  await click(wrapper, 'Добавить нащельник')
  await wrapper.get('[data-material]').setValue('11')
  await click(wrapper, 'Сохранить')
  expect(wrapper.text()).toContain('Не удалось сохранить нащельники')
  expect(wrapper.get('[data-material]').isVisible()).toBe(true)
  expect(useCalculation().coverStrips.value).toEqual([])
  await click(wrapper, 'Сохранить')
  expect(useCalculation().coverStrips.value[0]?.materialItemId).toBe(11)
  expect(wrapper.findAll('button').some(button => button.text() === 'Сохранить')).toBe(false)
})

it('retains the draft and confirmed list when saving fails', async () => {
  const calc = useCalculation(); calc.loadFromApi({ orderId: 1, productRowId: 2, modelId: '1', coverStrips: [{ materialItemId: 10, parameters: [{ attributeId: 5, colorId: 2 }] }] })
  const wrapper = await setup(); vi.mocked(saveWicketData).mockRejectedValueOnce(new Error('SQL SELECT secret'))
  await wrapper.find('[data-color]').setValue('3'); await click(wrapper, 'Далее')
  expect(calc.coverStrips.value[0]?.parameters[0]?.colorId).toBe(2)
  expect(wrapper.text()).toContain('Не удалось сохранить'); expect(wrapper.text()).not.toContain('SQL SELECT')
})
it('displays unavailable saved description and requires replacement', async () => {
  const calc = useCalculation(); calc.loadFromApi({ orderId: 1, productRowId: 2, modelId: '1', coverStrips: [{ materialItemId: 999, parameters: [{ attributeId: 5, colorId: 8 }] }], orders: [{ blockCode: 'coverStrips', blockName: 'Нащельники', params: [{ paramCode: 'coverStrip1', name: 'Нащельник 1', value: 'Сохранённое название и цвет' }] }] })
  const wrapper = await setup(); expect(wrapper.text()).toContain('Сохранённое название и цвет'); expect(wrapper.text()).toContain('Замените')
  expect(await (wrapper.vm as unknown as { validateBeforeLeave(): Promise<boolean> }).validateBeforeLeave()).toBe(false)
})
it('prevents a second edit or navigation while saving', async () => {
  let release!: (value: { lockVersion: number }) => void
  vi.mocked(saveWicketData).mockImplementationOnce(() => new Promise(resolve => { release = resolve }))
  const wrapper = await setup()
  await click(wrapper, 'Добавить нащельник')
  await wrapper.find('[data-material]').setValue('11')
  await click(wrapper, 'Сохранить')
  await click(wrapper, 'Далее')
  expect(saveWicketData).toHaveBeenCalledTimes(1)
  await click(wrapper, 'Добавить нащельник')
  expect(wrapper.findAll('[data-cover-strip-row]')).toHaveLength(1)
  expect(await (wrapper.vm as unknown as { validateBeforeLeave(): Promise<boolean> }).validateBeforeLeave()).toBe(false)
  release({ lockVersion: 1 })
  await flushPromises()
  expect(useCalculation().coverStrips.value).toHaveLength(1)
})
it('does not apply late catalog response to another product row', async () => {
  let release!: (value: { items: ReturnType<typeof item>[] }) => void
  vi.mocked(getCoverStrips).mockImplementationOnce(() => new Promise(resolve => { release = resolve }))
  const wrapper = mountCoverStrip()
  const calc = useCalculation()
  calc.loadFromApi({ orderId: 1, productRowId: 3, modelId: '1', coverStrips: [{ materialItemId: 11, parameters: [{ attributeId: 5, colorId: 4 }] }] })
  release({ items: [] }); await flushPromises()
  expect(calc.coverStripDrafts.value[0]?.unavailable).toBeUndefined()
  wrapper.unmount()
})
it('does not restore another row after a late failed save', async () => {
  let reject!: (error: Error) => void
  const wrapper = await setup()
  vi.mocked(saveWicketData).mockImplementationOnce(() => new Promise((_, fail) => { reject = fail }))
  await click(wrapper, 'Добавить нащельник'); await wrapper.find('[data-material]').setValue('11'); await click(wrapper, 'Сохранить')
  await click(wrapper, 'Далее')
  const calc = useCalculation(); calc.loadFromApi({ orderId: 1, productRowId: 3, modelId: '1', coverStrips: [] })
  reject(new Error('technical')); await flushPromises()
  expect(calc.coverStripDrafts.value).toEqual([])
  expect(calc.coverStrips.value).toEqual([])
})
it('keeps saved choices when recalculation fails', async () => {
  const { recalculate } = await import('../../app/api/wicket')
  vi.mocked(recalculate).mockRejectedValueOnce(new Error('technical'))
  const wrapper = await setup(); useCalculation().priceRetail.value = '100'
  await click(wrapper, 'Добавить нащельник'); await wrapper.find('[data-material]').setValue('11'); await click(wrapper, 'Сохранить')
  await click(wrapper, 'Далее')
  expect(useCalculation().coverStrips.value[0]?.materialItemId).toBe(11)
  expect(wrapper.text()).toContain('сохранены, но не удалось обновить цену')
})
it('restores unsaved additions on remount and uses stable IDs after catalog captions change', async () => {
  const wrapper = await setup()
  await click(wrapper, 'Добавить нащельник')
  await wrapper.find('[data-material]').setValue('10')
  wrapper.unmount()
  vi.mocked(getCoverStrips).mockResolvedValueOnce({ items: [{ ...item(10), name: 'Полностью другая подпись' }] })
  const second = await setup()
  expect(second.findAll('[data-cover-strip-row]')).toHaveLength(1)
  await second.find('[data-material]').setValue('10')
  await second.find('[data-color]').setValue('3')
  await click(second, 'Сохранить')
  await click(second, 'Далее')
  expect(vi.mocked(saveWicketData).mock.lastCall?.[0].coverStrips).toEqual([{ materialItemId: 10, parameters: [{ attributeId: 5, colorId: 3 }] }])
  await click(second, 'Удалить')
  await click(second, 'Далее')
  expect(useCalculation().coverStrips.value).toEqual([])
})
it('shows catalog names without adding dimensions and saves the selected material ID', async () => {
  vi.mocked(getCoverStrips).mockResolvedValueOnce({ items: [
    { ...item(10), name: 'Одинаковое название', attributes: { width: 40, height: 2000 } },
    { ...item(11), name: 'Одинаковое название', attributes: { width: 25, secondWidth: 25, height: 2500 } },
  ] })
  const wrapper = await setup()
  await click(wrapper, 'Добавить нащельник')
  const options = wrapper.find('[data-material]').findAll('option')
  expect(options.find(option => option.attributes('value') === '10')?.text().replace(/\s/g, ' ')).toBe('Одинаковое название — 10,00 ₽/шт.')
  expect(options.find(option => option.attributes('value') === '11')?.text().replace(/\s/g, ' ')).toBe('Одинаковое название — 10,00 ₽/шт.')
  await wrapper.find('[data-material]').setValue('11')
  await wrapper.find('[data-color]').setValue('3')
  await click(wrapper, 'Сохранить')
  expect(wrapper.get('[data-cover-strip-row] td').text()).toBe('Одинаковое название')
  await flushPromises()
  await click(wrapper, 'Далее')
  expect(vi.mocked(saveWicketData).mock.lastCall?.[0].coverStrips).toEqual([{ materialItemId: 11, parameters: [{ attributeId: 5, colorId: 3 }] }])
})

const frame = { token: 'b'.repeat(64), paintId: 1, colorId: 9, mode: 'fixed' as const, colorName: 'Новый цвет каркаса', note: null }
const pendingPieces = () => [1, 2, 3, 4].map(() => ({ materialItemId: 10, parameters: [{ attributeId: 5, colorId: 2 }], frameColorToken: 'a'.repeat(64), requiresColorConfirmation: true }))
it('confirms one identical piece while others remain pending and blocks leaving', async () => {
  const calc = useCalculation(); calc.loadFromApi({ orderId: 1, productRowId: 2, modelId: '1', coverStripFrameColor: frame, coverStrips: pendingPieces() }); calc.priceRetail.value = '100'
  const { recalculate } = await import('../../app/api/wicket')
  const wrapper = await setup()
  expect(wrapper.text()).toContain(frame.colorName)
  await wrapper.findAll('button').filter(b => b.text() === 'Подтвердить нащельник')[1]!.trigger('click'); await flushPromises()
  expect(saveWicketData).not.toHaveBeenCalled()
  expect(wrapper.findAll('button').filter(b => b.text() === 'Подтвердить нащельник')).toHaveLength(3)
  expect(recalculate).not.toHaveBeenCalled()
  expect(await (wrapper.vm as unknown as { validateBeforeLeave(): Promise<boolean> }).validateBeforeLeave()).toBe(false)
  await click(wrapper, 'Подтвердить нащельник')
  await click(wrapper, 'Подтвердить нащельник')
  expect(saveWicketData).not.toHaveBeenCalled()
  expect(wrapper.emitted('refreshPrice')).toBeUndefined()
  calc.priceRetail.value = ''
  await click(wrapper, 'Подтвердить нащельник')
  expect(saveWicketData).toHaveBeenCalledTimes(1)
  expect(wrapper.emitted('refreshPrice')).toHaveLength(1)
  expect(wrapper.emitted('next')).toBeUndefined()
  wrapper.unmount()
})
it.each([
  [{ ...frame, mode: 'custom', colorName: null, note: 'По образцу клиента' }, 'По образцу клиента'],
  [{ ...frame, mode: 'unset', colorName: null, note: null }, 'не задан'],
])('displays typed saved frame context %j', async (descriptor, text) => {
  useCalculation().loadFromApi({ orderId: 1, productRowId: 2, modelId: '1', coverStripFrameColor: descriptor, coverStrips: [] })
  const wrapper = await setup(); expect(wrapper.text()).toContain(text); wrapper.unmount()
})
it('color change acknowledges only edited card and deletion preserves other tokens', async () => {
  const calc = useCalculation(); calc.loadFromApi({ orderId: 1, productRowId: 2, modelId: '1', coverStripFrameColor: frame, coverStrips: pendingPieces() })
  const wrapper = await setup(); await wrapper.findAll('[data-color]')[2]!.setValue('3'); await flushPromises()
  expect(saveWicketData).not.toHaveBeenCalled()
  expect(wrapper.findAll('button').filter(b => b.text() === 'Подтвердить нащельник')).toHaveLength(3)
  await wrapper.findAll('button').filter(b => b.text() === 'Удалить')[0]!.trigger('click'); await flushPromises()
  expect(saveWicketData).not.toHaveBeenCalled()
  expect(wrapper.findAll('button').filter(b => b.text() === 'Подтвердить нащельник')).toHaveLength(2)
  for (let i = 0; i < 3; i++) await click(wrapper, 'Удалить')
  expect(wrapper.findAll('[data-cover-strip-row]')).toHaveLength(0)
  expect(saveWicketData).not.toHaveBeenCalled(); wrapper.unmount()
})
it('retains pending canonical state after stale confirmation and blocks leaving', async () => {
  const calc = useCalculation(); const piece = pendingPieces()[0]!
  calc.loadFromApi({ orderId: 1, productRowId: 2, modelId: '1', coverStripFrameColor: frame, coverStrips: [piece] })
  const newest = { ...frame, token: 'c'.repeat(64), colorName: 'Ещё один цвет' }
  vi.mocked(saveWicketData).mockResolvedValue({ lockVersion: 3, coverStripFrameColor: newest, coverStrips: [piece] })
  const wrapper = await setup(); await click(wrapper, 'Подтвердить нащельник'); await click(wrapper, 'Далее')
  expect(calc.coverStripDrafts.value[0]?.requiresColorConfirmation).toBe(true)
  expect(wrapper.text()).toContain('Ещё один цвет')
  expect(await (wrapper.vm as unknown as { validateBeforeLeave(): Promise<boolean> }).validateBeforeLeave()).toBe(false)
  wrapper.unmount()
})
it('does not overwrite newer draft color with an earlier canonical save response', async () => {
  const calc = useCalculation(); calc.loadFromApi({ orderId: 1, productRowId: 2, modelId: '1', coverStripFrameColor: frame, coverStrips: [pendingPieces()[0]!] })
  let release!: (value: import('../../app/api/wicket.types').WicketRootMutationResponse) => void
  vi.mocked(saveWicketData).mockImplementationOnce(() => new Promise(resolve => { release = resolve }))
  const wrapper = await setup(); await click(wrapper, 'Подтвердить нащельник'); await click(wrapper, 'Далее')
  await wrapper.find('[data-color]').setValue('3'); await flushPromises()
  release({ lockVersion: 2, coverStripFrameColor: frame, coverStrips: [{ ...pendingPieces()[0]!, frameColorToken: frame.token, requiresColorConfirmation: false }] }); await flushPromises()
  expect(vi.mocked(saveWicketData).mock.lastCall?.[0].coverStrips?.[0]?.parameters[0]?.colorId).toBe(3)
  expect((wrapper.find('[data-color]').element as HTMLSelectElement).value).toBe('3')
  wrapper.unmount()
})
it('rechecks canonical review requirements returned during the leave save', async () => {
  const calc = useCalculation(); const piece = pendingPieces()[0]!
  calc.loadFromApi({ orderId: 1, productRowId: 2, modelId: '1', coverStripFrameColor: frame, coverStrips: [{ ...piece, frameColorToken: frame.token, requiresColorConfirmation: false }] })
  vi.mocked(saveWicketData).mockResolvedValueOnce({ lockVersion: 3, coverStripFrameColor: { ...frame, token: 'c'.repeat(64) }, coverStrips: [{ ...piece, frameColorToken: frame.token }] })
  const wrapper = await setup()
  expect(await (wrapper.vm as unknown as { validateBeforeLeave(): Promise<boolean> }).validateBeforeLeave()).toBe(false)
  expect(calc.coverStripDrafts.value[0]?.requiresColorConfirmation).toBe(true); wrapper.unmount()
})
it('reselecting identical material or color IDs never acknowledges pending review', async () => {
  const calc = useCalculation(); calc.loadFromApi({ orderId: 1, productRowId: 2, modelId: '1', coverStripFrameColor: frame, coverStrips: [pendingPieces()[0]!] })
  const wrapper = await setup(); await wrapper.find('[data-color]').setValue('2'); await flushPromises()
  expect(calc.coverStripDrafts.value[0]?.requiresColorConfirmation).toBe(true)
  await wrapper.find('[data-material]').setValue('10'); await flushPromises()
  expect(calc.coverStripDrafts.value[0]?.requiresColorConfirmation).toBe(true)
  expect(calc.coverStripDrafts.value[0]?.frameColorToken).toBe('a'.repeat(64)); wrapper.unmount()
})
