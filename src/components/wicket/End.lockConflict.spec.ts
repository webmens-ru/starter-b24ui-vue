import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { reactive } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import WicketWizardPage from '../../pages/wicket/WicketWizardPage.vue'
import type { WicketRouteDefinition } from '../../pages/wicket/wicketRoute'

const { api } = vi.hoisted(() => ({ api: {
  get: vi.fn(),
  post: vi.fn(),
} }))

const router = {
  push: vi.fn(),
  replace: vi.fn(),
}

const route = reactive({ path: '/wicket/type1', query: { orderId: '42', productRowId: '7' } })

vi.mock('../../app/api', () => ({ default: api }))
vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => router,
}))

const ButtonStub = {
  props: ['label', 'disabled'],
  emits: ['click'],
  template: '<button :disabled="disabled" @click="$emit(\'click\')">{{ label }}<slot /></button>',
}
const ModalStub = {
  props: ['open', 'title', 'description'],
  template: '<section v-if="open"><h2>{{ title }}</h2><p>{{ description }}</p><slot /><slot name="footer" :close="() => undefined" /></section>',
}
const EmptyStep = { template: '<div>Шаг</div>' }
const wicketRoute: WicketRouteDefinition = {
  sections: [],
  menu: () => [],
  validations: () => new Map(),
  next: () => null,
  prev: () => null,
}

function response(data: unknown) {
  return { data: { data } }
}

describe('End lock-conflict integration', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    route.path = '/wicket/type1'
    route.query = { orderId: '42', productRowId: '7' }
    api.get.mockImplementation((url: string) => {
      if (url === '/api/wicket/type1/get-data') {
        return Promise.resolve(response({
          orderId: 42,
          productRowId: 7,
          modelId: '1',
          lockVersion: 4,
          activePage: 'page12',
          visitedPages: ['page7', 'page_additional_materials', 'page12'],
        }))
      }
      if (url === '/api/order/saved-price') {
        return Promise.resolve(response({ hasSavedPrice: false, isActual: false }))
      }
      if (url === '/api/wicket/accessory-composition') {
        return Promise.resolve(response({
          lockVersion: 4,
          lockComponents: [],
          skud: [],
          doorClosers: [],
          bumpers: [],
          orderTotals: { priceRetail: 0, priceDealer: 0 },
        }))
      }
      if (url === '/api/product-row/index') return Promise.resolve(response({ productRows: [] }))
      return Promise.resolve(response({ items: [] }))
    })
    api.post.mockRejectedValueOnce({ response: { status: 409 } })
  })

  it('propagates a calculation conflict from materials to the wizard reload modal', async () => {
    const MenuStub = { emits: ['select'], template: '<button @click="$emit(\'select\', { page: \'page_additional_materials\' })">Материалы</button>' }
    const wrapper = mount(WicketWizardPage, {
      props: { stepComponents: { page7: EmptyStep }, route: wicketRoute },
      global: {
        stubs: {
          App: { template: '<div><slot /></div>' },
          B24App: { template: '<div><slot /></div>' },
          B24Button: ButtonStub,
          Button: ButtonStub,
          B24Modal: ModalStub,
          WicketMenu: MenuStub,
          DrawingPanel: true,
          CalculateTable: true,
          Transition: false,
        },
      },
    })
    await flushPromises()
    await wrapper.findAll('button').find(button => button.text() === 'Материалы')!.trigger('click')
    await flushPromises()
    await wrapper.findAll('button').find(button => button.text() === 'Рассчитать')!.trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalledTimes(1)
    expect(api.post).toHaveBeenLastCalledWith('/api/order/calculate', expect.objectContaining({
      orderId: 42, productRowId: 7, modelId: '1', lockVersion: 4,
    }))
    expect(document.body.innerHTML).toContain('Требуется перезагрузка')
    wrapper.unmount()
  })
})
