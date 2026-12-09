import { afterEach, expect, it, vi } from 'vitest'
import { revealSelectedFillingMaterial } from './revealSelectedFillingMaterial'

function createStep() {
  const step = document.createElement('main')
  step.innerHTML = `
    <div class="filling-table-scroll" aria-busy="true">
      <table>
        <thead><tr><th>Материал</th></tr></thead>
        <tbody><tr><td><input type="checkbox" checked></td></tr></tbody>
      </table>
    </div>`
  document.body.append(step)
  const table = step.querySelector<HTMLElement>('.filling-table-scroll')!
  const header = table.querySelector('thead')!
  const row = table.querySelector('tbody tr')!
  vi.spyOn(table, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 100, 400, 300))
  vi.spyOn(header, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 100, 400, 40))
  vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 280, 400, 60))
  return { step, table }
}

afterEach(() => {
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

it('waits for the catalog and aligns the checked row below the header once', async () => {
  const { step, table } = createStep()
  const stop = revealSelectedFillingMaterial(step)
  expect(table.scrollTop).toBe(0)
  table.setAttribute('aria-busy', 'false')
  await vi.waitFor(() => expect(table.scrollTop).toBe(140))
  table.scrollTop = 40
  table.setAttribute('aria-busy', 'true')
  table.setAttribute('aria-busy', 'false')
  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
  expect(table.scrollTop).toBe(40)
  expect(step.scrollTop).toBe(0)
  stop()
})

it('leaves the scroll position alone after the user interacts', async () => {
  const { step, table } = createStep()
  const stop = revealSelectedFillingMaterial(step)
  table.dispatchEvent(new Event('wheel', { bubbles: true }))
  table.setAttribute('aria-busy', 'false')
  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
  expect(table.scrollTop).toBe(0)
  stop()
})
