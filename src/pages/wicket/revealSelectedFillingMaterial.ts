export function revealSelectedFillingMaterial(step: HTMLElement): () => void {
  let frame: number | undefined
  const interactionEvents = ['pointerdown', 'keydown', 'wheel'] as const
  const observer = new MutationObserver(schedule)

  function stop(): void {
    observer.disconnect()
    if (frame !== undefined) cancelAnimationFrame(frame)
    for (const event of interactionEvents) step.removeEventListener(event, stop, true)
  }

  function schedule(): void {
    if (frame !== undefined) return
    frame = requestAnimationFrame(() => {
      frame = undefined
      const table = step.querySelector<HTMLElement>('.filling-table-scroll')
      if (!table || table.getAttribute('aria-busy') === 'true') return
      const row = table.querySelector('tbody > tr:has(> td:first-child input[type="checkbox"]:checked)')
      const header = table.querySelector('thead')
      if (!row || !header) return

      table.scrollTop += row.getBoundingClientRect().top - table.getBoundingClientRect().top
        - table.clientTop - header.getBoundingClientRect().height
      stop()
    })
  }

  observer.observe(step, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-busy', 'class', 'checked'] })
  for (const event of interactionEvents) step.addEventListener(event, stop, { capture: true, passive: true })
  schedule()
  return stop
}
