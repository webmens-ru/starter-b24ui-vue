import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { useCalculation } from '../../composables/useCalculation'
import Painting from './Painting.vue'
import PaintCatalogTable from './shared/PaintCatalogTable.vue'
import Type3Drawing from './drawing/type3/Type3Drawing.vue'
import { useWicketFormStore } from '../../stores/wicket/wicketFormStore'
import type { VueWrapper } from '@vue/test-utils'
import type { PaintItem } from '../../app/api/wicket.types'
vi.mock('../../app/api/wicket', async original => ({ ...(await original<typeof import('../../app/api/wicket')>()), getColorShield: vi.fn(), saveWicketData: vi.fn().mockResolvedValue({}), recalculate: vi.fn() }))
const { getColorShield, saveWicketData, recalculate } = await import('../../app/api/wicket')
const color = (id: number) => ({ id, name: `Color ${id}`, label: `Color ${id} - Description`, hex: '#112233', image: null })
const paint = (id: number, colors: ReturnType<typeof color>[], extra: Partial<PaintItem> = {}): PaintItem => ({ id, name: `Paint ${id}`, paintCategoryId: extra.isFixedColor === false ? (extra.isCustomerSupplied === false ? 32 : 33) : 30, paintCategoryName: 'Category', isFixedColor: true, requiresColorNote: false, isCustomerSupplied: false, colors, primers: [] as Array<{id:number;name:string}>, paintTypeId: null, paintTypeName: null, consumptionRate: null, ...extra })
const catalog = () => ({ colorShield: [paint(1, [color(91)]), paint(2, [color(91), color(92)]), paint(3, [color(93), color(94)]), paint(4, [], { isFixedColor: false, requiresColorNote: true, isCustomerSupplied: true })], paintCategories: [{ id: 30, name: 'Category', isFixedColor: true, requiresColorNote: false, isCustomerSupplied: false }, {id:32,name:'Individual',isFixedColor:false,requiresColorNote:true,isCustomerSupplied:false}, {id:33,name:'Customer',isFixedColor:false,requiresColorNote:false,isCustomerSupplied:true}] })
const selectStub = { props: ['modelValue', 'items', 'disabled'], template: `<select :value="modelValue ?? ''" :disabled="disabled" @change="$emit('update:modelValue', $event.target.value)"><option value=""></option><option v-for="item in items" :value="item.id" :disabled="item.type === 'label'">{{item.label}}</option></select>` }
const render = (mode: 'paint' | 'primer' = 'paint') => mount(Painting, { props: { mode }, global: { stubs: { B24SelectMenu: selectStub, SelectMenu: selectStub, B24Button: { props: ['label','disabled'], template: '<button :disabled="disabled">{{label}}</button>' }, Button: { props: ['label','disabled'], template: '<button :disabled="disabled">{{label}}</button>' } } } })
async function choosePaint(w: VueWrapper, id: string): Promise<void> {
 const data = vi.mocked(getColorShield).mock.results.slice().reverse().find(result => result.type === 'return')
 if (!data) throw new Error('Catalog has not loaded')
 const response = await data.value
 const item = response.colorShield.find((paint: PaintItem) => paint.id === Number(id)) as PaintItem
 if (item.isFixedColor && !item.isCustomerSupplied) {
  await w.get('[data-paint-category="30"]').trigger('click')
  const colorId = item.colors.find(color => color.id === useCalculation().paintColorId.value)?.id ?? item.colors[0]?.id
  await w.get(`[data-paint-checkbox="${id}:${colorId}"]`).trigger('click')
 } else {
  if (!w.find('[data-testid="paint-product"]').exists()) await w.get(`[data-paint-category="${item.paintCategoryId}"]`).trigger('click')
  await w.get(`[data-paint-product-checkbox="${id}"]`).trigger('click')
 }
}
async function chooseColor(w: VueWrapper, id: string): Promise<void> {
 const paintId = w.getComponent(PaintCatalogTable).props('paintId')
 await w.get(`[data-paint-checkbox="${paintId}:${id}"]`).trigger('click')
}
describe('separate paint and color', () => {
 beforeEach(() => { setActivePinia(createPinia()); vi.clearAllMocks(); vi.mocked(saveWicketData).mockReset().mockResolvedValue({ lockVersion: 2 }); const c=useCalculation(); c.orderId.value=42;c.productRowId.value=7;c.modelId.value='1';vi.mocked(getColorShield).mockResolvedValue(catalog()) })
 it('lists individual paints with prices and without type headings', async () => {
  const data = catalog()
  data.colorShield.push(
    paint(81, [], { isFixedColor: false, isCustomerSupplied: false, paintTypeId: 10, paintTypeName: 'Порошковая', priceM2: 1012 }),
    paint(82, [], { isFixedColor: false, isCustomerSupplied: false, paintTypeId: 20, paintTypeName: 'Эмаль', priceM2: 880 }),
  )
  vi.mocked(getColorShield).mockResolvedValueOnce(data)
  const w = render()
  await flushPromises()
  await w.get('[data-paint-category="32"]').trigger('click')

  const table = w.get('[data-testid="paint-product"]')
  const ids = () => table.findAll('[data-paint-product-checkbox]').map(option => option.attributes('value'))
  expect(ids()).toEqual(['81', '82'])
  expect(table.findAll('tbody tr').map(row => row.get('td:last-child').text().replace(/\s/g, ' '))).toEqual([
    '1 012,00 ₽', '880,00 ₽',
  ])
  await table.get('[data-material-sort="price"]').trigger('click')
  expect(ids()).toEqual(['82', '81'])
  await w.get('input[aria-label="Поиск по названию краски"]').setValue('Paint 81')
  expect(ids()).toEqual(['81'])
  w.unmount()
 })
 it('renders color labels while storing the raw name and ID', async () => {
  const c = useCalculation()
  c.loadFromApi({ paintId: 2, paintColorId: 91 })
  const w = render()
  await flushPromises()
  expect(w.get('tbody').text()).toContain('Color 92 - Description')
  expect(w.get<HTMLInputElement>('[data-paint-checkbox="2:91"]').element.checked).toBe(true)
  await chooseColor(w, '92')
  await flushPromises()
  expect(c.paintColorId.value).toBe(92)
  expect(c.colorShieldName.value).toBe('Color 92')
  expect(saveWicketData).toHaveBeenCalledWith(expect.objectContaining({ paintColorId: 92 }))
  w.unmount()
 })
 it('clears the drawing preview immediately for an empty category without overwriting saved paint', async () => {
  const data = catalog()
  data.paintCategories.push({ id: 31, name: 'Renamed category', isFixedColor: true, requiresColorNote: false, isCustomerSupplied: true })
  vi.mocked(getColorShield).mockResolvedValueOnce(data)
  const c = useCalculation()
  c.loadFromApi({ paintId: 1, paintColorId: 91 })
  c.colorShieldHex.value = '#315c2b'
  c.widthProyema.value = '900'
  c.heightProyema.value = '2000'
  c.hasStolby.value = 1
  c.postsPresenceProblem.value = null
  c.postProfileProblem.value = null
  c.jumperPlacementProblem.value = null
  c.postProfile.value = { sizeA: 50, sizeB: 50 }
  c.fillSide.value = 0
  c.jumperPlacement.value = 'none'
  c.openingOrientation.value = { opensOutward: true, hingeSide: 'left' }
  const drawing = mount(Type3Drawing)
  const w = render()
  await flushPromises()
  expect(c.colorShieldHex.value).toBe('#315c2b')
  expect(drawing.get('[data-testid="type3-posts"]').attributes('fill')).toBe('#315c2b')
  await w.get('[data-paint-category="31"]').trigger('click')
  expect(c.colorShieldHex.value).toBe('')
  expect(drawing.get('[data-testid="type3-posts"]').attributes('fill')).toBe('#66686c')
  expect(useWicketFormStore().colorShieldHex).toBe('#315c2b')
  expect(c.paintId.value).toBe(1)
  expect(c.paintColorId.value).toBe(91)
  expect(saveWicketData).not.toHaveBeenCalled()
  w.unmount()
  expect(c.colorShieldHex.value).toBe('#315c2b')
  drawing.unmount()
 })

 it('updates neutral preview after a new category color is acknowledged', async () => {
  const data = catalog()
  data.paintCategories.push({ id: 31, name: 'Renamed category', isFixedColor: true, requiresColorNote: false, isCustomerSupplied: false })
  data.colorShield.push(paint(5, [{ ...color(95), hex: '#abcdef' }], { paintCategoryId: 31 }))
  vi.mocked(getColorShield).mockResolvedValueOnce(data)
  const c = useCalculation()
  c.loadFromApi({ paintId: 1, paintColorId: 91 })
  c.colorShieldHex.value = '#315c2b'
  const w = render()
  await flushPromises()
  expect(w.find('[data-paint-category="31"]').exists()).toBe(false)
  expect(c.colorShieldHex.value).toBe('#315c2b')
  await choosePaint(w, '5')
  await flushPromises()
  expect(c.paintId.value).toBe(5)
  expect(c.colorShieldHex.value).toBe('#abcdef')
  expect(c.colorShieldPreviewHex.value).toBeNull()
  w.unmount()
  expect(c.colorShieldHex.value).toBe('#abcdef')
 })

 it('clears the note draft when switching categories and does not reuse it on return', async () => {
  const data = catalog()
  data.colorShield.push(paint(5, [], { paintCategoryId: 31, isFixedColor: false, requiresColorNote: true }))
  data.paintCategories.push({ id: 31, name: 'Other caption', isFixedColor: false, requiresColorNote: true, isCustomerSupplied: false })
  vi.mocked(getColorShield).mockResolvedValueOnce(data)
  const c = useCalculation()
  c.loadFromApi({ paintId: 4, paintColorId: null, colorShieldNote: 'Old sample' })
  const w = render()
  await flushPromises()
  expect(w.get('textarea').element.value).toBe('Old sample')
  await w.get('[data-paint-category="30"]').trigger('click')
  expect(w.find('textarea').exists()).toBe(false)
  await w.get('[data-paint-category="31"]').trigger('click')
  expect(w.get('textarea').element.value).toBe('')
  await choosePaint(w, '5')
  await flushPromises()
  expect(w.get('textarea').element.value).toBe('')
  expect(await w.vm.validateBeforeLeave()).toBe(false)
  expect(saveWicketData).not.toHaveBeenCalled()
  expect(c.colorShieldNote.value).toBe('Old sample')
  await w.get('[data-paint-category="30"]').trigger('click')
  await choosePaint(w, '4')
  await flushPromises()
  expect(w.get('textarea').element.value).toBe('')
  w.unmount()
 })

 it('shows a version conflict instead of misreporting the painting selection', async () => {
  const c=useCalculation(); c.loadFromApi({paintId:1,paintColorId:91})
  const w=render(); await flushPromises()
  vi.mocked(saveWicketData).mockRejectedValueOnce({response:{status:409,data:{message:'Позиция уже была изменена'}}})
  expect(await w.vm.validateBeforeLeave()).toBe(false)
  expect(w.text()).toContain('Перезагрузите страницу')
  w.unmount()
 })
 it('shows reference prices alongside paint and primer names while keeping selection IDs', async () => {
  const response = catalog()
  response.colorShield[0] = paint(1, [color(91)], { priceM2: 62.5, primers: [{ id: 51, name: 'Грунт', priceM2: 200 }] })
  vi.mocked(getColorShield).mockResolvedValueOnce(response)
  const c = useCalculation(); c.loadFromApi({ paintId: 1, paintColorId: 91 })
  const w = render(); await flushPromises()
  expect(w.get('[data-paint-row="1:91"]').element.closest('tr')?.textContent?.replace(/\s/g, ' ')).toContain('62,50 ₽')
  expect(w.find('[data-testid="paint-primer"]').exists()).toBe(false)
  w.unmount()
  vi.mocked(getColorShield).mockResolvedValueOnce(response)
  const primer = render('primer'); await flushPromises()
  expect(primer.get('[data-testid="paint-primer"]').text().replace(/\s/g, ' ')).toContain('200,00 ₽')
  await primer.get('input[value="51"]').setValue(true); await flushPromises()
  expect(c.primerId.value).toBe(51)
  primer.unmount()
 })
 it('applies saved server review metadata after paint success and preserves it on failure', async () => {
  const c = useCalculation(); const oldFrame = { token: 'a'.repeat(64), paintId: 1, colorId: 91, mode: 'fixed' as const, colorName: 'Old', note: null }; const nextFrame = { ...oldFrame, token: 'b'.repeat(64), colorId: 92, colorName: 'Next' }
  const piece = { materialItemId: 10, parameters: [{ attributeId: 5, colorId: 2 }], frameColorToken: oldFrame.token, requiresColorConfirmation: false }
  c.loadFromApi({ paintId: 1, paintColorId: 91, coverStripFrameColor: oldFrame, coverStrips: [piece] }); c.priceRetail.value = '100'
  const w = render(); await flushPromises()
  vi.mocked(saveWicketData).mockRejectedValueOnce(new Error('failed'))
  await choosePaint(w, '2'); await flushPromises()
  expect(c.coverStripFrameColor.value).toEqual(oldFrame)
  vi.mocked(saveWicketData).mockResolvedValueOnce({ lockVersion: 3, coverStripFrameColor: nextFrame, coverStrips: [{ ...piece, requiresColorConfirmation: true }] })
  await chooseColor(w, '92'); await flushPromises()
  expect(c.coverStripFrameColor.value).toEqual(nextFrame)
  expect(c.coverStripDrafts.value[0]?.requiresColorConfirmation).toBe(true)
  expect(recalculate).not.toHaveBeenCalled(); w.unmount()
 })
 it('ignores late painting success after product context changes', async () => {
  const c = useCalculation(); c.loadFromApi({ paintId: 1, paintColorId: 91 }); const w = render(); await flushPromises()
  let release!: (value: { lockVersion: number }) => void
  vi.mocked(saveWicketData).mockImplementationOnce(() => new Promise(resolve => { release = resolve }))
  await choosePaint(w, '2'); await flushPromises()
  c.productRowId.value = 8; c.loadFromApi({ paintId: 3, paintColorId: 93, coverStrips: [] })
  release({ lockVersion: 3 }); await flushPromises()
  expect(c.paintId.value).toBe(3); expect(c.paintColorId.value).toBe(93); w.unmount()
 })
 it('merges fixed categories and keeps filters distinct for identically named types', async () => {
  const data = catalog()
  data.paintCategories.push({id:31,name:'Renamed',isFixedColor:true,requiresColorNote:false,isCustomerSupplied:false})
  data.colorShield[1] = paint(2,[color(92)],{paintCategoryId:31,paintTypeId:20,paintTypeName:'Same caption'})
  data.colorShield[0] = paint(1,[color(91)],{paintTypeId:10,paintTypeName:'Same caption'})
  vi.mocked(getColorShield).mockResolvedValueOnce(data)
  const w=render(); await flushPromises()
  expect(w.findAll('[data-paint-category]')).toHaveLength(3)
  expect(w.get('[data-paint-category="30"]').text()).toBe('Стандарт/не стандарт')
  await w.get('[data-testid="paint-type-filter"]').setValue('20')
  expect(w.findAll('tbody tr')).toHaveLength(1)
  await w.get('[data-paint-checkbox="2:92"]').trigger('click'); await flushPromises()
  expect(useCalculation().getFullSavePayload()).toMatchObject({paintId:2,paintColorId:92})
  w.unmount()
 })
 it('saves a complete numeric pair once when selecting its checkbox', async () => {
  const c=useCalculation(); c.loadFromApi({paintId:1,paintColorId:91}); const w=render(); await flushPromises()
  expect(saveWicketData).not.toHaveBeenCalled()
  await w.get('[data-paint-checkbox="3:94"]').trigger('click'); await flushPromises()
  expect(w.get<HTMLInputElement>('[data-paint-checkbox="3:94"]').element.checked).toBe(true)
  expect(w.get<HTMLInputElement>('[data-paint-checkbox="1:91"]').element.checked).toBe(false)
  expect(saveWicketData).toHaveBeenCalledTimes(1)
  expect(c.getFullSavePayload()).toMatchObject({paintId:3,paintColorId:94}); w.unmount()
 })
 it('retains shared colors and auto selects a sole color', async()=>{const c=useCalculation();c.loadFromApi({paintId:1,paintColorId:91});const w=render();await flushPromises();await choosePaint(w, '2');await flushPromises();expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({paintId:2,paintColorId:91}));await choosePaint(w, '1');await flushPromises();expect(c.paintColorId.value).toBe(91);w.unmount()})
 it('retains failed local choice and saved pair for retry',async()=>{const c=useCalculation();c.loadFromApi({paintId:1,paintColorId:91});const w=render();await flushPromises();vi.mocked(saveWicketData).mockRejectedValueOnce(new Error('Failed'));await choosePaint(w, '3');await flushPromises();expect(c.paintId.value).toBe(1);expect(w.get<HTMLInputElement>('[data-paint-checkbox="3:93"]').element.checked).toBe(true);expect(await w.vm.validateBeforeLeave()).toBe(true);expect(c.paintId.value).toBe(3);w.unmount()})
 it('uses flags after every label is renamed and requires only explicit note flag',async()=>{const data=catalog();data.colorShield=data.colorShield.map(p=>({...p,name:'Renamed paint',paintCategoryName:'Renamed category',colors:p.colors.map(c=>({...c,name:'Renamed color'}))}));data.paintCategories[0]!.name='Renamed';vi.mocked(getColorShield).mockResolvedValueOnce(data);const c=useCalculation();const w=render();await flushPromises();await choosePaint(w, '4');await flushPromises();expect(w.find('textarea').exists()).toBe(true);expect(await w.vm.validateBeforeLeave()).toBe(false);await w.get('textarea').setValue('Sample');expect(await w.vm.validateBeforeLeave()).toBe(true);expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({paintId:4,paintColorId:null,providesPaintCode:'customer'}));expect(c.data.value.find(b=>b.blockCode==='painting')?.params).toContainEqual({paramCode:'paintProduct',name:'Краска',value:'Renamed paint'});w.unmount()})
 it('preserves unavailable saved pair but cannot offer it for a new selection',async()=>{const c=useCalculation();c.loadFromApi({paintId:99,paintColorId:999,colorShieldName:'Historical',paintSelectionUnavailable:true,paintSelection:{isFixedColor:true,requiresColorNote:false,isPaintAvailable:true}});const w=render();await flushPromises();expect(w.text()).toContain('Historical');expect(await w.vm.validateBeforeLeave()).toBe(true);await choosePaint(w, '3');await flushPromises();expect(c.paintId.value).toBe(3);expect(w.get('tbody').text()).not.toContain('Historical');w.unmount()})
 it('allows customer painting without catalog',async()=>{useCalculation().fillSide.value=0;vi.mocked(getColorShield).mockRejectedValueOnce(new Error('Offline'));const w=render();await flushPromises();await w.get('input[value="customer"]').setValue();await flushPromises();expect(await w.vm.validateBeforeLeave()).toBe(true);expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({doesPaintingFrameCode:'customer'}));w.unmount()})
 it('does not select a paint or rewrite an existing pair while loading', async () => {
  const c = useCalculation()
  const w = render()
  await flushPromises()
  expect(c.paintId.value).toBeNull()
  expect(w.find('tbody [aria-pressed="true"]').exists()).toBe(false)
  expect(await w.vm.validateBeforeLeave()).toBe(false)
  expect(saveWicketData).not.toHaveBeenCalled()
  w.unmount()
 })
 it.each([true, false])('uses category flags before paint selection and validates comment required=%s', async required => {
  const data = catalog()
  data.paintCategories.push({ id: 72, name: 'Renamed category', isFixedColor: false, requiresColorNote: required, isCustomerSupplied: !required })
  data.colorShield.push(paint(82, [], { name: 'Renamed product', paintCategoryId: 72, isFixedColor: false, requiresColorNote: required, isCustomerSupplied: !required }))
  vi.mocked(getColorShield).mockResolvedValueOnce(data)
  const c = useCalculation()
  c.loadFromApi({ paintId: 1, paintColorId: 91 })
  const w = render()
  await flushPromises()
  await w.get('[data-paint-category="72"]').trigger('click')
  expect(w.find('[data-testid="paint-color"]').exists()).toBe(false)
  expect(w.get('textarea').element.required).toBe(required)
  expect(w.text()).toContain(required ? 'Комментарий к окраске' : 'Комментарий к окраске (необязательно)')
  await choosePaint(w, '82')
  await flushPromises()
  await w.get('textarea').setValue('   ')
  expect(await w.vm.validateBeforeLeave()).toBe(!required)
  if (required) {
   expect(w.text()).toContain('Укажите требования к индивидуальной окраске')
   expect(saveWicketData).not.toHaveBeenCalled()
  } else {
   expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ paintId: 82, paintColorId: null, colorShieldNote: '', providesPaintCode: 'customer' }))
  }
  await w.get('textarea').setValue('  По образцу заказчика  ')
  expect(await w.vm.validateBeforeLeave()).toBe(true)
  expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ paintId: 82, paintColorId: null, colorShieldNote: 'По образцу заказчика', providesPaintCode: required ? 'manufacturer' : 'customer' }))
  w.unmount()
 })
 it('keeps optional individual notes optional', async () => {
  const data = catalog()
  data.colorShield[3]!.requiresColorNote = false
  vi.mocked(getColorShield).mockResolvedValueOnce(data)
  const w = render()
  await flushPromises()
  await choosePaint(w, '4')
  await flushPromises()
  expect(w.get('textarea').attributes('required')).toBeUndefined()
  expect(await w.vm.validateBeforeLeave()).toBe(true)
  w.unmount()
 })
 it('preserves hidden saved material choices while customer performs painting', async () => {
  const c = useCalculation()
  c.loadFromApi({fillingSideCount:0,paintId:4,paintColorId:null,colorShieldNote:'Sample',primerId:20,doesPaintingFrameCode:'customer'})
  const w = render()
  await flushPromises()
  expect(w.find('[data-testid="paint-product"]').exists()).toBe(false)
  expect(await w.vm.validateBeforeLeave()).toBe(true)
  expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({paintId:4,paintColorId:null,primerId:20,colorShieldNote:'Sample'}))
  await w.get('input[value="manufacturer"]').setValue()
  await flushPromises()
  expect(w.get('textarea').element.value).toBe('Sample')
  w.unmount()
 })
 it('clears an incompatible primer after a successful new paint save', async () => {
  const data = catalog()
  data.colorShield[0]!.primers = [{id:10,name:'Primer'}]
  vi.mocked(getColorShield).mockResolvedValueOnce(data)
  const c=useCalculation()
  c.loadFromApi({paintId:1,paintColorId:91,primerId:10})
  const w=render()
  await flushPromises()
  expect(w.find('[data-testid="paint-primer"]').exists()).toBe(false)
  expect(c.primerId.value).toBe(10)
  await choosePaint(w, '2')
  await flushPromises()
  expect(c.primerId.value).toBeNull()
  expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({primerId:null}))
  w.unmount()
 })
 it('does not expose server field validation details and blocks leaving', async () => {
  const c=useCalculation();c.loadFromApi({paintId:1,paintColorId:91})
  const w=render();await flushPromises()
  vi.mocked(saveWicketData).mockRejectedValueOnce({response:{data:{errors:{paintColorId:['Incompatible color']}}}})
  expect(await w.vm.validateBeforeLeave()).toBe(false)
  expect(w.text()).not.toContain('Incompatible color')
  expect(w.text()).toContain('Не удалось сохранить окраску')
  w.unmount()
 })
 it('allows leaving after saved painting when recalculation fails', async () => {
  const c=useCalculation();c.loadFromApi({paintId:1,paintColorId:91});c.priceRetail.value='1000'
  const w=render();await flushPromises()
  c.data.value.push({ blockCode: 'price', blockName: 'Renamed price', params: [] })
  vi.mocked(recalculate).mockRejectedValueOnce({ response: { data: { problems: [{ message: 'Price failed' }] } } })
  expect(await w.vm.validateBeforeLeave()).toBe(true)
  expect(w.text()).not.toContain('Окраска сохранена')
  expect(w.text()).not.toContain('Price failed')
  expect(c.data.value.some(block => block.blockCode === 'price')).toBe(false)
  w.unmount()
 })
 it('does not expose catalog error responses', async () => {
  vi.mocked(getColorShield).mockRejectedValueOnce(new Error('Private server catalog failure'))
  const w = render()
  await flushPromises()
  expect(w.text()).not.toContain('Private server catalog failure')
  expect(w.text()).toContain('Не удалось загрузить краски')
  w.unmount()
 })
 it('does not preserve an unavailable paint through the unavailable-color exception', async () => {
  const c=useCalculation();c.loadFromApi({paintId:99,paintColorId:999,paintSelectionUnavailable:true,paintSelection:{isFixedColor:true,requiresColorNote:false,isPaintAvailable:false}})
  const w=render();await flushPromises()
  expect(await w.vm.validateBeforeLeave()).toBe(false)
  expect(saveWicketData).not.toHaveBeenCalled()
  w.unmount()
 })

 it('locks material inputs while saving and shares the pending acknowledgement with Next', async () => {
  const c = useCalculation()
  c.loadFromApi({ paintId: 1, paintColorId: 91, paintName: 'Paint 1', colorShieldName: 'Color 91' })
  const w = render()
  await flushPromises()
  let resolveSave!: (response: {lockVersion:number}) => void
  vi.mocked(saveWicketData).mockImplementationOnce(() => new Promise(resolve => { resolveSave = resolve }))
  await choosePaint(w, '2')
  expect(w.get<HTMLInputElement>('[data-paint-checkbox="2:91"]').element.disabled).toBe(true)
  expect(w.get<HTMLInputElement>('[data-testid="paint-color-filter"]').element.disabled).toBe(true)
  expect(w.get<HTMLFieldSetElement>('fieldset').element.disabled).toBe(true)
  expect(w.findAll('button').find(button => button.text() === 'Далее')?.attributes('disabled')).toBeDefined()
  // Even synthetic emissions from a disabled child must not start an overlapping write.
  w.getComponent(PaintCatalogTable).vm.$emit('select', 1, 91)
  w.getComponent(PaintCatalogTable).vm.$emit('select', 2, 92)
  const leaving = w.vm.validateBeforeLeave()
  await flushPromises()
  expect(saveWicketData).toHaveBeenCalledTimes(1)
  expect(c.paintId.value).toBe(1)
  resolveSave({lockVersion:2})
  expect(await leaving).toBe(true)
  expect(c.getFullSavePayload()).toMatchObject({paintId:2,paintColorId:91})
  expect(w.get<HTMLInputElement>('[data-paint-checkbox="2:91"]').element.disabled).toBe(false)
  expect(w.get<HTMLInputElement>('[data-paint-checkbox="2:91"]').element.checked).toBe(true)
  w.unmount()
 })
 it('unlocks a failed in-flight save and retries the retained complete draft', async () => {
  const c=useCalculation();c.loadFromApi({paintId:1,paintColorId:91})
  const w=render();await flushPromises()
  let rejectSave!: (cause: Error) => void
  vi.mocked(saveWicketData).mockImplementationOnce(() => new Promise((_resolve,reject) => {rejectSave=reject}))
  await choosePaint(w, '2')
  const leaving=w.vm.validateBeforeLeave()
  rejectSave(new Error('Retry needed'))
  expect(await leaving).toBe(false)
  expect(c.paintId.value).toBe(1)
  expect(w.get<HTMLInputElement>('[data-paint-checkbox="2:91"]').element.disabled).toBe(false)
  expect(await w.vm.validateBeforeLeave()).toBe(true)
  expect(saveWicketData).toHaveBeenCalledTimes(2)
  expect(c.paintId.value).toBe(2)
  w.unmount()
 })
 it('clears incompatible individual notes atomically on fixed-color success and requires a new note on return', async () => {
  const c=useCalculation();c.loadFromApi({paintId:4,paintColorId:null,colorShieldNote:'Old sample'})
  const w=render();await flushPromises()
  vi.mocked(saveWicketData).mockRejectedValueOnce(new Error('Rejected fixed paint'))
  await choosePaint(w, '1');await flushPromises()
  expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({paintId:1,paintColorId:91,colorShieldNote:''}))
  expect(c.getFullSavePayload()).toMatchObject({paintId:4,paintColorId:null,colorShieldNote:'Old sample'})
  expect(await w.vm.validateBeforeLeave()).toBe(true)
  expect(c.colorShieldNote.value).toBe('')
  expect(c.data.value.find(block=>block.blockCode==='painting')?.params.some(param=>param.paramCode==='paintNote')).toBe(false)
  await choosePaint(w, '4');await flushPromises()
  expect(await w.vm.validateBeforeLeave()).toBe(false)
  expect(w.get('textarea').element.value).toBe('')
  w.unmount()
 })
 it('retains the draft note when switching between valid individual paints', async () => {
  const data=catalog()
  data.colorShield.push(paint(5, [], { isFixedColor:false, requiresColorNote:true }))
  vi.mocked(getColorShield).mockResolvedValueOnce(data)
  const c=useCalculation();c.loadFromApi({paintId:4,paintColorId:null,colorShieldNote:'Required sample'})
  const w=render();await flushPromises()
  await choosePaint(w, '5');await flushPromises()
  expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({paintId:5,colorShieldNote:'Required sample'}))
  expect(c.colorShieldNote.value).toBe('Required sample')
  w.unmount()
 })
 it('summarizes the acknowledged pair when customer painting preserves a rejected material draft', async () => {
  const c=useCalculation();c.loadFromApi({fillingSideCount:0,paintId:1,paintColorId:91,paintName:'Paint 1',colorShieldName:'Color 91'})
  const w=render();await flushPromises()
  vi.mocked(saveWicketData).mockRejectedValueOnce(new Error('Rejected'))
  await choosePaint(w, '3');await flushPromises()
  await w.get('input[value="customer"]').setValue();await flushPromises()
  expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({paintId:1,paintColorId:91}))
  const params=c.data.value.find(block=>block.blockCode==='painting')?.params
  expect(params).toContainEqual({paramCode:'paintProduct',name:'Краска',value:'Paint 1'})
  expect(params).toContainEqual({paramCode:'color',name:'Цвет рамы',value:'Color 91'})
  w.unmount()
 })

 it('keeps inputs locked until the price response for the acknowledged save finishes', async () => {
  const c=useCalculation();c.loadFromApi({paintId:1,paintColorId:91});c.priceRetail.value='1000'
  const w=render();await flushPromises()
  let resolvePrice!: (response: {priceDealer:string;priceRetail:string}) => void
  vi.mocked(recalculate).mockImplementationOnce(() => new Promise(resolve => {resolvePrice=resolve}))
  await choosePaint(w, '2');await flushPromises()
  expect(c.paintId.value).toBe(2)
  expect(w.get<HTMLInputElement>('[data-paint-checkbox="2:91"]').element.disabled).toBe(true)
  const leaving=w.vm.validateBeforeLeave()
  expect(saveWicketData).toHaveBeenCalledTimes(1)
  resolvePrice({priceDealer:'1500',priceRetail:'2000'})
  expect(await leaving).toBe(true)
  expect(c.priceRetail.value).toBe('2000')
  expect(w.get<HTMLInputElement>('[data-paint-checkbox="2:91"]').element.disabled).toBe(false)
  w.unmount()
 })

 // Defensive wire-boundary resilience: individual flags are valid, but the unavailable-color
 // flag is anomalous with a null palette FK. It must not silently discard a visible note edit.
 it('keeps editable individual notes independent of preserved material state at the history boundary', async () => {
  const c=useCalculation()
  c.loadFromApi({paintId:4,paintColorId:null,colorShieldNote:'Saved sample',paintSelectionUnavailable:true,paintSelection:{isFixedColor:false,requiresColorNote:true,isPaintAvailable:true}})
  const w=render();await flushPromises()
  w.get('textarea').element.value='   '
  await w.get('textarea').trigger('input')
  expect(await w.vm.validateBeforeLeave()).toBe(false)
  expect(saveWicketData).not.toHaveBeenCalled()
  w.get('textarea').element.value='Edited sample'
  await w.get('textarea').trigger('input')
  vi.mocked(saveWicketData).mockRejectedValueOnce(new Error('Note rejected'))
  expect(await w.vm.validateBeforeLeave()).toBe(false)
  expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({paintId:4,paintColorId:null,colorShieldNote:'Edited sample'}))
  expect(c.colorShieldNote.value).toBe('Saved sample')
  expect(await w.vm.validateBeforeLeave()).toBe(true)
  expect(c.colorShieldNote.value).toBe('Edited sample')
  expect(c.data.value.find(block=>block.blockCode==='painting')?.params).toContainEqual({paramCode:'paintNote',name:'Примечание к цвету краски',value:'Edited sample'})
  w.unmount()
 })
 it('keeps a local individual-note draft hidden and unsaved while customer performs painting', async () => {
  const c=useCalculation();c.loadFromApi({fillingSideCount:0,paintId:4,paintColorId:null,colorShieldNote:'Saved sample'})
  const w=render();await flushPromises()
  w.get('textarea').element.value='Local sample'
  await w.get('textarea').trigger('input')
  await w.get('input[value="customer"]').setValue();await flushPromises()
  expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({paintId:4,colorShieldNote:'Saved sample',doesPaintingFrameCode:'customer'}))
  expect(c.colorShieldNote.value).toBe('Saved sample')
  expect(w.find('textarea').exists()).toBe(false)
  w.unmount()
 })

 it('shows only compatible primers on the second painting step and saves an explicit no-primer choice', async () => {
  const response = catalog()
  response.colorShield[0]!.primers = [{ id: 51, name: 'Переименованный грунт' }]
  response.colorShield[1]!.primers = [{ id: 52, name: 'Грунт другой краски' }]
  vi.mocked(getColorShield).mockResolvedValueOnce(response)
  const c = useCalculation(); c.loadFromApi({ paintId: 1, paintColorId: 91, primerId: 51 })
  const w = render('primer'); await flushPromises()
  expect(c.activePage.value).toBe('page_priming')
  expect(w.findComponent(PaintCatalogTable).exists()).toBe(false)
  expect(w.find('[aria-label="Категория краски"]').exists()).toBe(false)
  expect(w.find('input[name="doesPaintingFrame"]').exists()).toBe(false)
  expect(w.get('[data-testid="paint-primer"]').text()).toContain('Переименованный грунт')
  expect(w.get('[data-testid="paint-primer"]').text()).not.toContain('Грунт другой краски')
  await w.get('input[value="51"]').setValue(false); await flushPromises()
  expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ paintId: 1, paintColorId: 91, primerId: null }))
  expect(c.primerId.value).toBeNull()
  expect(w.find('input[name="providesPrimer"]').exists()).toBe(false)
  expect(await w.vm.validateBeforeLeave()).toBe(true)
  w.unmount()
 })
 it('searches and sorts compatible primers without setting a default choice', async () => {
  const response = catalog()
  response.colorShield[0]!.primers = [
   { id: 51, name: 'Акриловая', priceM2: 90 },
   { id: 52, name: 'Цинковая', priceM2: 120 },
  ]
  vi.mocked(getColorShield).mockResolvedValueOnce(response)
  const c = useCalculation(); c.loadFromApi({ paintId: 1, paintColorId: 91 })
  const w = render('primer'); await flushPromises()
  const rows = () => w.findAll('[data-testid="paint-primer"] tbody input').map(input => input.attributes('value'))
  expect(rows()).toEqual(['52', '51'])
  await w.get('[data-material-sort="name"]').trigger('click')
  expect(rows()).toEqual(['51', '52'])
  await w.get('input[type="search"]').setValue('  ЦИНК  ')
  expect(rows()).toEqual(['52'])
  expect(w.find('input:checked').exists()).toBe(false)
  expect(await w.vm.validateBeforeLeave()).toBe(true)
  expect(c.primerId.value).toBeNull()
  w.unmount()
 })
 it('keeps saved primer after a rejected second-step save and retries the draft', async () => {
  const response = catalog(); response.colorShield[0]!.primers = [{ id: 51, name: 'Грунт А' }, { id: 52, name: 'Грунт Б' }]
  vi.mocked(getColorShield).mockResolvedValueOnce(response)
  const c = useCalculation(); c.loadFromApi({ paintId: 1, paintColorId: 91, primerId: 51, primerName: 'Грунт А', providesPrimerCode: 'customer' })
  const w = render('primer'); await flushPromises()
  vi.mocked(saveWicketData).mockRejectedValueOnce(new Error('network unavailable'))
  await w.get('input[value="52"]').setValue(true); await flushPromises()
  expect(c.primerId.value).toBe(51)
  expect(w.text()).toContain('Не удалось сохранить')
  expect(await w.vm.validateBeforeLeave()).toBe(true)
  expect(c.primerId.value).toBe(52)
  expect(c.primerName.value).toBe('Грунт Б')
  expect(w.find('input[name="providesPrimer"]').exists()).toBe(false)
  expect(c.providesPrimer.value).toBe('manufacturer')
  expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ primerId: 52 }))
  expect(vi.mocked(saveWicketData).mock.lastCall?.[0]).not.toHaveProperty('providesPrimerCode')
  w.unmount()
 })

})
