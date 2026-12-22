import ColorSelectMenu from '../shared/ColorSelectMenu.vue'
import T3FenceEdge from './T3FenceEdge.vue'
import FillingAppearanceFields from '../shared/FillingAppearanceFields.vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, expect, it, vi } from 'vitest'
import { getFillingAppearanceOptions, getFenceGapOptions, getFenceTable, saveWicketData } from '../../../app/api/wicket'
import { useCalculation } from '../../../composables/useCalculation'
import T3FenceYard from './T3FenceYard.vue'
vi.mock('../../../app/api/wicket', async original => ({
  ...(await original<typeof import('../../../app/api/wicket')>()),
  getFillingAppearanceOptions: vi.fn().mockResolvedValue({ manufacturers: [], colors: [{ id: 8, name: 'Сохранённый цвет', hex: '#123456', image: null }] }),
  getFenceTable: vi.fn(), getFenceGapOptions: vi.fn(), saveWicketData: vi.fn(),
}))
beforeEach(() => {
  sessionStorage.clear()
  vi.mocked(getFillingAppearanceOptions).mockReset().mockResolvedValue({
    manufacturers: [], colors: [{ id: 8, name: 'Сохранённый цвет', hex: '#123456', image: null }],
  })
  setActivePinia(createPinia())
  const calc = useCalculation(); calc.reset()
  calc.orderId.value = calc.number.value = 42; calc.productRowId.value = 7; calc.modelId.value = '3'
  calc.colorYardId.value = 8; calc.colorYard.value = 'Сохранённый цвет'; calc.colorYardHex.value = '#123456'
  calc.thicknessFacade.value = '100'; calc.gapName.value = 28; calc.layingFacadeCode.value = 'gap'
  vi.mocked(getFenceTable).mockReset().mockResolvedValue({ table: [{ id: 2, company: 'Любое имя', material: 'Переименовано', widthFence: '100', typeOfCoating: 'Покрытие' }], pagination: { page: 1, pageSize: 100, totalCount: 1, pageCount: 1 } })
  vi.mocked(getFenceGapOptions).mockReset().mockResolvedValue([{ id: 3, gapMm: 28, label: 'Имя не используется', quantity: 7 }, { id: 4, gapMm: 0, label: 'Без числа', quantity: 6 }])
  vi.mocked(saveWicketData).mockReset().mockResolvedValue(undefined as never)
})
function page() { return mount(T3FenceYard, { global: { stubs: { B24Button: true, B24Modal: true, MaterialFilterMenu: { name: 'MaterialFilterMenu', props: ['label', 'disabled', 'modelValue'], template: '<span>{{ label }}</span>' } } } }) }
it('filters the complete server-side catalog to the facade width and saves inherited laying', async () => {
  const wrapper = page(); await flushPromises()
  expect(getFenceTable).toHaveBeenLastCalledWith('3', expect.objectContaining({ widthFence: ['100'] }), 1)
  expect(wrapper.findAll('span').some(span => span.text() === 'Ширина штакетника')).toBe(false)
  expect(wrapper.findAll('span').some(span => span.text() === 'Форма')).toBe(true)
  await wrapper.get('tbody input').setValue(true); await flushPromises()
  expect(await wrapper.vm.validateBeforeLeave()).toBe(true)
  expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ idYard: 2, widthFenceYard: '100', layingYardCode: 'gap', gapYardMm: 28, numberOfSticksYard: 7 }))
  expect(useCalculation().gapYardMm.value).toBe(28)
})
it('allows another width in butt mode and calculates its own count', async () => {
  const calc = useCalculation(); calc.gapName.value = 0; calc.layingFacadeCode.value = 'butt'
  vi.mocked(getFenceTable).mockResolvedValueOnce({ table: [{ id: 2, company: 'Поставщик', material: 'Материал', widthFence: '120', typeOfCoating: 'Покрытие' }], pagination: { page: 1, pageSize: 100, totalCount: 1, pageCount: 1 } })
  const wrapper = page(); await flushPromises()
  expect(getFenceTable).toHaveBeenLastCalledWith('3', expect.objectContaining({ widthFence: [] }), 1)
  await wrapper.get('tbody input').setValue(true); await flushPromises()
  expect(await wrapper.vm.validateBeforeLeave()).toBe(true)
  expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ widthFenceYard: '120', layingYardCode: 'butt', gapYardMm: 0, numberOfSticksYard: 6 }))
})
it('retries inherited layout after a failed material save', async () => {
  vi.mocked(saveWicketData).mockRejectedValueOnce(new Error('network'))
  const wrapper = page(); await flushPromises()
  await wrapper.get('tbody input').setValue(true); await flushPromises()
  expect(await wrapper.vm.validateBeforeLeave()).toBe(false)
  expect(wrapper.text()).toContain('Не удалось сохранить материал')
  expect(await wrapper.vm.validateBeforeLeave()).toBe(true)
  expect(useCalculation().layingYardCode.value).toBe('gap')
})
it('does not restore an incompatible historical material into the selectable row', async () => {
  const calc = useCalculation(); calc.idYard.value = 9; calc.thicknessYard.value = '120'
  const wrapper = page(); await flushPromises()
  expect(wrapper.findAll('tbody input')).toHaveLength(1)
  expect(await wrapper.vm.validateBeforeLeave()).toBe(false)
})

it('keeps the required yard material and its inherited layout selected', async () => {
  const wrapper = page(); await flushPromises()
  const checkbox = wrapper.get<HTMLInputElement>('tbody input')
  await checkbox.setValue(true); await flushPromises()
  expect(await wrapper.vm.validateBeforeLeave()).toBe(true)
  const id = useCalculation().idYard.value
  const saves = vi.mocked(saveWicketData).mock.calls.length
  expect(id).toBeTruthy()
  await checkbox.setValue(false); await flushPromises()
  expect(checkbox.element.checked).toBe(true)
  expect(useCalculation().idYard.value).toBe(id)
  expect(saveWicketData).toHaveBeenCalledTimes(saves)
  wrapper.unmount()
})

it('uses profile metadata independently of captions and clears a previous overlay for legacy material', async () => {
  const calc = useCalculation()
  calc.idFacade.value = ''; calc.idYard.value = ''
  const row = { id: 303, company: 'Переименовано', material: 'Произвольное название', widthFence: '100', typeOfCoating: 'Другое имя', profileId: 12, profileWidth: 100, profileImage: '/profile.png', minTrimWidth: 35, maxTrimWidth: 65 }
  vi.mocked(getFenceTable).mockResolvedValueOnce({ table: [row, { ...row, id: 304, profileId: null, profileImage: null }], pagination: { page: 1, pageSize: 100, totalCount: 2, pageCount: 1 } })
  const wrapper = page()
  await flushPromises()
  await wrapper.findAll('tbody input')[0]!.setValue(true)
  await flushPromises()
  expect(await wrapper.vm.validateBeforeLeave()).toBe(true)
  expect(calc.reliefYardImage.value).toBe('/profile.png')
  expect(calc.thicknessYard.value).toBe('100')
  await wrapper.findAll('tbody input')[1]!.setValue(true)
  await flushPromises()
  expect(await wrapper.vm.validateBeforeLeave()).toBe(true)
  expect(calc.reliefYardImage.value).toBe('')
  wrapper.unmount()
})

it('places the full-width color field directly below the restored row and persists its choice', async () => {
  const calc = useCalculation()
  calc.idYard.value = 100
  calc.thicknessYard.value = '100'
  const wrapper = page()
  await flushPromises()
  const appearance = wrapper.getComponent(FillingAppearanceFields)
  expect(appearance.props('showManufacturer')).toBe(false)
  expect(appearance.props('fenceId')).toBe(useCalculation().idYard.value)
  expect(appearance.props('side')).toBe('yard')
  expect(appearance.props('fullWidth')).toBe(true)
  const appearanceCell = appearance.element.closest('td')
  expect(appearanceCell?.getAttribute('colspan')).toBe('5')
  expect(appearanceCell?.parentElement).toBe(wrapper.get('tbody tr.selected').element.nextElementSibling)
  appearance.vm.$emit('change')
  await flushPromises()
  expect(saveWicketData).not.toHaveBeenCalled()
  expect(await wrapper.vm.validateBeforeLeave()).toBe(true)
  expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ colorYardId: 8, colorYard: 'Сохранённый цвет' }))
  wrapper.unmount()
})


it('inherits manufacturer FK and caption from the selected material and hides manual manufacturer selection', async () => {
  const calc = useCalculation()
  calc.manufacturerYardId.value = 99
  calc.materialSupplierYard.value = 'Старое название'
  const row = { id: 999, manufacturerId: 37, manufacturerName: 'Переименовано', company: 'Другое имя', material: '* Штакетник 100', widthFence: '100', typeOfCoating: 'Покрытие', profileMarking: 'Профиль 100', price: 1250.5 }
  vi.mocked(getFenceTable).mockResolvedValueOnce({ table: [row], pagination: { page: 1, pageSize: 100, totalCount: 1, pageCount: 1 } })
  const wrapper = page()
  await flushPromises()
  const inputs = wrapper.findAll('tbody input')
  await inputs[inputs.length - 1]!.setValue(true)
  await flushPromises()
  expect(await wrapper.vm.validateBeforeLeave()).toBe(true)
  expect(calc.manufacturerYardId.value).toBe(37)
  expect(calc.materialSupplierYard.value).toBe('Переименовано')
  expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ manufacturerYardId: 37, materialSupplierYard: 'Переименовано' }))
  expect(wrapper.findComponent(FillingAppearanceFields).props('showManufacturer')).toBe(false)
  expect(wrapper.find('thead').text()).toContain('Цена за 1 п.м.')
  expect(wrapper.text()).toContain('* Штакетник 100')
  expect(wrapper.text()).not.toContain('Профиль 100')
  wrapper.unmount()
})

it('locks the exact facade material for a double-sided gap while keeping appearance editable', async () => {
  const c = useCalculation()
  c.fillSide.value = 2
  c.idFacade.value = 2
  c.idYard.value = ''
  c.materialFacade.value = 'Материал фасада'
  c.colorFacadeId.value = 8
  c.colorFacade.value = 'Сохранённый цвет'
  c.fenceEdgeFacadeId.value = 7
  c.raspolozheniyePolotna.value = 'vertical'
  c.fenceEdgeOptions.value = [{ id: 7, name: 'Первый', isHorizontal: 1, isVertical: 1, maskFile: null, materialIds: [2] }, { id: 8, name: 'Другой край', isHorizontal: 1, isVertical: 1, maskFile: null, materialIds: [2] }]
  vi.mocked(getFenceTable).mockResolvedValueOnce({
    table: [
      { id: 2, company: 'Поставщик', material: 'Материал фасада', widthFence: '100', typeOfCoating: 'Глянец', price: 100 },
      { id: 3, company: 'Поставщик', material: 'Другой материал', widthFence: '100', typeOfCoating: 'Матовое', price: 200 },
    ],
    pagination: { page: 1, pageSize: 100, totalCount: 2, pageCount: 1 },
  })
  const w = page()
  await flushPromises()
  expect(c.idYard.value).toBe('')
  expect(c.colorYardId.value).toBe(8)
  expect(w.get('th[aria-sort="descending"] button').attributes('data-material-sort')).toBe('selected')
  const material = w.get('tbody tr:first-child.selected')
  expect(material.text()).toContain('Материал фасада')
  expect(material.find('[aria-label="Выбрано"]').exists()).toBe(true)
  expect(w.findAll('tbody tr:has(input[type="checkbox"])')).toHaveLength(0)
  expect(w.text()).not.toContain('Другой материал')
  const lockedFilter = w.getComponent({ name: 'MaterialFilterMenu' })
  expect(lockedFilter.props('disabled')).toBe(true)
  expect(lockedFilter.props('modelValue')).toEqual(['2'])
  expect(c.idYard.value).toBe('')
  const appearance = w.getComponent(FillingAppearanceFields)
  expect(material.element.nextElementSibling?.contains(appearance.element)).toBe(true)
  expect(appearance.props('fullWidth')).toBe(true)
  expect(appearance.props('disabled')).toBe(false)
  expect(appearance.element.parentElement?.classList.contains('md:grid-cols-2')).toBe(true)
  w.getComponent(T3FenceEdge).getComponent(ColorSelectMenu).vm.$emit('update:modelValue', 8)
  await flushPromises()
  expect(saveWicketData).not.toHaveBeenCalled()
  expect(await w.vm.validateBeforeLeave()).toBe(true)
  expect(c.fenceEdgeYardId.value).toBe(8)
  expect(c.idYard.value).toBe(2)
  w.unmount()
})
