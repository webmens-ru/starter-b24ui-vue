import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { useCalculation } from '../../composables/useCalculation'
import { saveWicketData, recalculate } from '../../app/api/wicket'
import IsTherelock from './IsTherelock.vue'

vi.mock('../../app/api/wicket', async importOriginal => ({
  ...(await importOriginal<typeof import('../../app/api/wicket')>()),
  saveWicketData: vi.fn().mockResolvedValue(undefined),
  recalculate: vi.fn().mockResolvedValue({ priceRetail: 1000, priceDealer: 900 }),
}))

function mountPresence() {
  return mount(IsTherelock, { global: { stubs: { B24Button: {
    props: ['label'], emits: ['click'], template: '<button @click="$emit(\'click\')">{{ label }}</button>',
  } } } })
}

describe('root lock numeric presence', () => {
  beforeEach(() => {
    sessionStorage.clear();
    setActivePinia(createPinia())
    vi.clearAllMocks()
    const calc = useCalculation()
    calc.reset()
    calc.number.value = 42
    calc.productRowId.value = 7
    calc.modelId.value = '1'
    calc.lockSetId.value = 819
    calc.isThereLock.value = 1
  })

  it('assigns manufacturer installation when the manufacturer supplies the lock', async () => {
    const calc = useCalculation()
    calc.providesLock.value = 'manufacturer'
    calc.lockInstaller.value = 'customer'
    const wrapper = mountPresence()
    await flushPromises()
    expect(wrapper.find('input[name="lockInstaller"]').exists()).toBe(false)

    await wrapper.findAll('button').find(button => button.text() === 'Далее')!.trigger('click')
    await flushPromises()
    expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({
      providesLock: 'manufacturer', lockInstaller: 'manufacturer',
    }))
    expect(wrapper.emitted('next')).toHaveLength(1)

    await wrapper.get('input[name="providesLock"][value="customer"]').setValue()
    await flushPromises()
    expect(wrapper.find('input[name="lockInstaller"]').exists()).toBe(false)
    expect(saveWicketData).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('saves a special lock with automatic manufacturer installation and its note', async () => {
    const calc = useCalculation()
    calc.lockInstaller.value = 'customer'
    const wrapper = mountPresence()
    await flushPromises()
    expect(wrapper.find('textarea#customerLockNote').exists()).toBe(false)
    await wrapper.get('input[name="providesLock"][value="special"]').setValue()
    await flushPromises()
    expect(wrapper.find('input[name="lockInstaller"]').exists()).toBe(false)
    expect(calc.isThereLock.value).toBe(1)
    expect(saveWicketData).not.toHaveBeenCalled()
    await wrapper.get('textarea#customerLockNote').setValue('Особый замок\nСогласовать врезку')
    await wrapper.findAll('button').find(button => button.text() === 'Далее')!.trigger('click')
    await flushPromises()
    expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ specialLockConfiguration: 1, providesLock: 'customer', lockSetId: null, lockInstaller: 'manufacturer', customerLockNote: 'Особый замок\nСогласовать врезку' }))
    wrapper.unmount()
  })

  it.each(['special', 'customer'])('blocks the %s lock without a note', async mode => {
    const wrapper = mountPresence()
    await flushPromises()
    await wrapper.get(`input[name="providesLock"][value="${mode}"]`).setValue()
    await wrapper.get('textarea#customerLockNote').setValue('   ')
    await wrapper.findAll('button').find(button => button.text() === 'Далее')!.trigger('click')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Заполните примечание')
    expect(wrapper.emitted('next')).toBeUndefined()
    expect(saveWicketData).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('restores the special selection and the note when reopening', async () => {
    const calc = useCalculation()
    calc.loadFromApi({
      providesLockCode: 'customer', lockInstallerCode: 'customer', lockSetId: null,
      specialLockConfiguration: 1, customerLockNote: 'Особый замок',
    })
    const wrapper = mountPresence()
    await flushPromises()
    expect(wrapper.get('input[name="providesLock"][value="special"]').element).toHaveProperty('checked', true)
    expect(wrapper.get('textarea#customerLockNote').element).toHaveProperty('value', 'Особый замок')
    await wrapper.get('textarea#customerLockNote').setValue('Обновлённое примечание')
    await wrapper.findAll('button').find(button => button.text() === 'Далее')!.trigger('click')
    await flushPromises()
    expect(saveWicketData).toHaveBeenCalledWith(expect.objectContaining({
      specialLockConfiguration: 1, lockInstaller: 'manufacturer',
    }))
    expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ customerLockNote: 'Обновлённое примечание' }))
    expect(wrapper.emitted('next')).toHaveLength(1)
    wrapper.unmount()
  })

  it('saves the multiline customer lock note before proceeding', async () => {
    const calc = useCalculation()
    const wrapper = mountPresence()
    await flushPromises()
    expect(wrapper.find('textarea#customerLockNote').exists()).toBe(false)
    await wrapper.get('input[name="providesLock"][value="customer"]').setValue()
    await flushPromises()

    const note = 'Замок заказчика\nПередать комплект в цех'
    await wrapper.get('textarea#customerLockNote').setValue(note)
    await wrapper.findAll('button').find(button => button.text() === 'Далее')!.trigger('click')
    await flushPromises()
    expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ customerLockNote: note }))
    expect(calc.customerLockNote.value).toBe(note)
    expect(wrapper.emitted('next')).toHaveLength(1)
    await wrapper.get('input[name="lock-presence"][value="0"]').setValue()
    await flushPromises()
    expect(wrapper.find('textarea#customerLockNote').exists()).toBe(false)
    expect(wrapper.get('input[name="lock-presence"][value="0"]').element).toHaveProperty('checked', true)
    await wrapper.findAll('button').find(button => button.text() === 'Далее')!.trigger('click')
    await flushPromises()
    expect(calc.customerLockNote.value).toBe('')
    wrapper.unmount()
  })

  it('restores the note from a saved customer lock', async () => {
    const calc = useCalculation()
    calc.loadFromApi({ providesLockCode: 'customer', lockSetId: null, customerLockNote: 'Сохранённое примечание' })
    const wrapper = mountPresence()
    await flushPromises()
    expect(wrapper.get('textarea#customerLockNote').element).toHaveProperty('value', 'Сохранённое примечание')
    wrapper.unmount()
  })

  it('uses canonical presence rather than a contradictory caption', async () => {
    const calc = useCalculation()
    calc.isThereLockName.value = 'Нет'
    const wrapper = mountPresence()
    await flushPromises()
    expect(wrapper.findAll('input[name="providesLock"]')).toHaveLength(3)
    expect(wrapper.get('input[name="lock-presence"][value="1"]').element).toHaveProperty('checked', true)
    expect(saveWicketData).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('does not guess an invalid presence or leave before an explicit choice', async () => {
    const calc = useCalculation()
    calc.loadFromApi({ lockSetId: 'bad' })
    calc.isThereLockName.value = 'Есть'
    const wrapper = mountPresence()
    await flushPromises()
    expect(wrapper.findAll('input[name="providesLock"]')).toHaveLength(0)
    expect(saveWicketData).not.toHaveBeenCalled()
    await wrapper.findAll('button').find(button => button.text() === 'Далее')!.trigger('click')
    expect(wrapper.emitted('next')).toBeUndefined()
    expect(recalculate).not.toHaveBeenCalled()
    await wrapper.get('input[name="lock-presence"][value="0"]').setValue()
    await flushPromises()
    expect(wrapper.get('input[name="lock-presence"][value="0"]').element).toHaveProperty('checked', true)
    await wrapper.findAll('button').find(button => button.text() === 'Далее')!.trigger('click')
    await flushPromises()
    expect(calc.isThereLock.value).toBe(0)
    expect(calc.lockSetId.value).toBe(null)
    expect(saveWicketData).toHaveBeenLastCalledWith(expect.objectContaining({ lockSetId: null }))
    wrapper.unmount()
  })

  it('restores numeric presence and root fields on rejection even with a renamed caption', async () => {
    const calc = useCalculation()
    calc.isThereLockName.value = 'Переименовано'
    calc.providesLock.value = 'customer'
    calc.lockInstaller.value = 'manufacturer'
    calc.priceRetail.value = 1000
    vi.mocked(saveWicketData).mockRejectedValueOnce(new Error('rejected'))
    const wrapper = mountPresence()
    await flushPromises()
    await wrapper.get('input[name="lock-presence"][value="0"]').setValue()
    await wrapper.findAll('button').find(button => button.text() === 'Далее')!.trigger('click')
    await flushPromises()
    expect(calc.isThereLock.value).toBe(1)
    expect(calc.lockSetId.value).toBe(819)
    expect(calc.providesLock.value).toBe('customer')
    expect(calc.lockInstaller.value).toBe('manufacturer')
    expect(wrapper.get('input[name="lock-presence"][value="0"]').element).toHaveProperty('checked', true)
    expect(recalculate).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})
