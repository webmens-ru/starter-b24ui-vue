import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import { type2Route } from '../pages/wicket/type2Route'

const data = ref<Array<{
  blockCode?: string
  blockName: string
  params: Array<{ paramCode?: string; name: string; value: string }>
}>>([])
const number = ref<number | null>(2577)
const model = ref('"Стандарт" 50/50/МП8')
const priceDealer = ref<string | null>(null)
const priceRetail = ref<string | null>(null)
const customerLockNote = ref('')
const specialLockConfiguration = ref(false)
const customerFillingNote = ref('')
const customerNetNote = ref('')
const netWidthProviderTop = ref('')
const netWidthProviderLower = ref('')
const netWidthProviderSide = ref('')
const specialPostsNote = ref('')
const specialPostsConfiguration = ref(false)

vi.mock('../composables/useCalculation', () => ({
  useCalculation: () => ({ data, number, model, priceDealer, priceRetail, customerLockNote, specialLockConfiguration, customerFillingNote, customerNetNote, netWidthProviderTop, netWidthProviderLower, netWidthProviderSide, specialPostsNote, specialPostsConfiguration }),
}))

import CalculateTable from './CalculateTable.vue'

function mountTable() {
  return mount(CalculateTable, {
    global: {
      stubs: {
        B24TableWrapper: { template: '<div><slot /></div>' },
      },
    },
  })
}

describe('CalculateTable summary accordion', () => {
  beforeEach(() => {
    data.value = [
      {
        blockName: 'Вариант изготовления',
        params: [{ name: 'Материал заполнения', value: 'Предоставляет изготовитель' }],
      },
      {
        blockName: 'Заполнение',
        params: [{ name: 'Сторона заполнения', value: 'Одна сторона' }],
      },
    ]
    priceDealer.value = null
    priceRetail.value = null
    customerLockNote.value = ''
    customerFillingNote.value = ''
    customerNetNote.value = ''
  })

  it('по умолчанию показывает свёрнутую сводку', () => {
    const wrapper = mountTable()
    const toggle = wrapper.get('[data-testid="calculation-summary-toggle"]')

    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(wrapper.text()).not.toContain('№ 2577')
    expect(wrapper.text()).not.toContain('Предоставляет изготовитель')
  })

  it('показывает блоки в порядке шагов по их кодам', async () => {
    data.value = [
      { blockCode: 'fillingYard', blockName: 'Двор', params: [] },
      { blockCode: 'filling', blockName: 'Заполнение', params: [] },
      { blockCode: 'extra', blockName: 'Дополнительные сведения', params: [] },
      { blockCode: 'opening', blockName: 'Проем', params: [] },
      { blockCode: 'postsOpeningJumper', blockName: 'Переименованные столбы', params: [] },
      { blockCode: 'fillingFacade', blockName: 'Фасад', params: [] },
    ]
    const originalCodes = data.value.map(block => block.blockCode)
    const wrapper = mountTable()
    await wrapper.setProps({
      blockOrder: type2Route.sections.flatMap(section => section.summaryBlockCodes ?? []),
    })
    await wrapper.get('[data-testid="calculation-summary-toggle"]').trigger('click')
    expect(wrapper.findAll('td[colspan="2"]').map(cell => cell.text())).toEqual([
      'Проём', 'Переименованные столбы', 'Заполнение', 'Фасад', 'Двор', 'Дополнительные сведения',
    ])
    expect(data.value.map(block => block.blockCode)).toEqual(originalCodes)
  })

  it('formats millimeter fields by code and retains values in the snapshot', async () => {
    data.value = [
      { blockCode: 'opening', blockName: 'Проём', params: [
        { paramCode: 'width', name: 'Переименованное поле', value: '1000.6' },
        { paramCode: 'openingNote', name: 'Примечание', value: '1000.6' },
      ] },
      { blockCode: 'fillingFacade', blockName: 'Фасад', params: [
        { paramCode: 'louverGap', name: 'Зазор', value: '8,49 мм' },
      ] },
    ]
    const wrapper = mountTable()
    await wrapper.get('[data-testid="calculation-summary-toggle"]').trigger('click')
    expect(wrapper.findAll('td:not([colspan])').map(cell => cell.text()).filter((_, index) => index % 2)).toEqual([
      '1001', '1000.6', '8 мм',
    ])
    expect(data.value[0]?.params[0]?.value).toBe('1000.6')
  })

  it('shows multiline customer notes under their coded sections', async () => {
    data.value = [{ blockCode: 'lock', blockName: 'Другой заголовок', params: [] }]
    customerLockNote.value = 'Замок заказчика\nПередать комплект'
    customerFillingNote.value = 'Сайдинг заказчика'
    customerNetNote.value = 'Сетка заказчика'
    const wrapper = mountTable()
    await wrapper.get('[data-testid="calculation-summary-toggle"]').trigger('click')
    const rows = wrapper.findAll('tbody tr').map(row => row.findAll('td').map(cell => cell.element.textContent?.trim()))
    expect(rows).toEqual([
      ['Другой заголовок'],
      ['Примечание к замку заказчика', 'Замок заказчика\nПередать комплект'],
      ['Заполнение'],
      ['Примечание к заполнению заказчика', 'Сайдинг заказчика'],
      ['Тип щита'],
      ['Примечание к сетке заказчика', 'Сетка заказчика'],
    ])
    expect(data.value[0]?.params).toEqual([])
  })

  it('повторяет подписи и порядок полей формы проёма', async () => {
    data.value = [{
      blockCode: 'opening',
      blockName: 'Проем',
      params: [
        { paramCode: 'width', name: 'Ширина', value: '800' },
        { paramCode: 'height', name: 'Высота', value: '1900' },
        { paramCode: 'clearance', name: 'Просвет', value: '30' },
        { paramCode: 'openingCondition', name: 'Состояние проема', value: 'Готов' },
      ],
    }]
    const wrapper = mountTable()
    await wrapper.get('[data-testid="calculation-summary-toggle"]').trigger('click')
    expect(wrapper.findAll('tbody tr').map(row => row.findAll('td').map(cell => cell.text()))).toEqual([
      ['Проём'],
      ['Готовность проёма на момент заказа', 'Готов'],
      ['Ширина в мм', '800'],
      ['Высота в мм', '1900'],
      ['Просвет в мм', '30'],
    ])
    expect(data.value[0]?.params[0]?.name).toBe('Ширина')
  })

  it('скрывает цену из блоков и полей расчёта', async () => {
    priceDealer.value = '44121.62'
    priceRetail.value = '49024.02'
    data.value.push({
      blockCode: 'price',
      blockName: 'Цена',
      params: [
        { paramCode: 'dealerPrice', name: 'Дилерская цена', value: priceDealer.value },
        { paramCode: 'retailPrice', name: 'Рек. розн. цена', value: priceRetail.value },
      ],
    })
    const wrapper = mountTable()
    await wrapper.get('[data-testid="calculation-summary-toggle"]').trigger('click')
    const rows = () => wrapper.findAll('tbody td').map(cell => cell.text())
    expect(rows()).not.toContain('Цена')
    expect(rows()).not.toContain('44121.62')
    expect(rows()).not.toContain('49024.02')
    expect(data.value.some(block => block.blockCode === 'price')).toBe(true)

    data.value = data.value.filter(block => block.blockCode !== 'price')
    await wrapper.vm.$nextTick()
    expect(rows()).not.toContain('Цена')
    expect(rows()).not.toContain('49024.02')
  })

  it('uses the presentation schema sent by the server', async () => {
    const schema = document.createElement('script')
    schema.id = 'wicket-summary-presentation'
    schema.type = 'application/json'
    schema.textContent = JSON.stringify({
      postsOpeningJumper: { label: 'Столбы и открывание', fields: { openingOption: 'Открывание' } },
      opening: { label: 'Проём' },
    })
    document.head.append(schema)
    try {
      data.value = [
        { blockCode: 'opening', blockName: 'Проем', params: [] },
        { blockCode: 'postsOpeningJumper', blockName: 'Столбы', params: [
          { paramCode: 'openingOption', name: 'Вариант открытия', value: 'Наружу' },
        ] },
      ]
      const wrapper = mountTable()
      await wrapper.get('[data-testid="calculation-summary-toggle"]').trigger('click')
      expect(wrapper.findAll('tbody td').map(cell => cell.text())).toEqual([
        'Столбы и открывание', 'Открывание', 'Наружу', 'Проём',
      ])
    } finally {
      schema.remove()
    }
  })

  it('раскрывает и повторно сворачивает всю сводку по клику на шапку', async () => {
    const wrapper = mountTable()
    const toggle = wrapper.get('[data-testid="calculation-summary-toggle"]')

    await toggle.trigger('click')

    expect(toggle.attributes('aria-expanded')).toBe('true')
    expect(wrapper.text()).toContain('№ 2577')
    expect(wrapper.text()).toContain('Вариант изготовления')
    expect(wrapper.text()).toContain('Предоставляет изготовитель')
    expect(wrapper.findAll('[data-testid^="summary-section-toggle-"]')).toHaveLength(0)

    await toggle.trigger('click')

    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(wrapper.text()).not.toContain('№ 2577')
    expect(wrapper.text()).not.toContain('Предоставляет изготовитель')
  })
})
