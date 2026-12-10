export function selectRequiredTableRow(event: Event, alreadySelected: boolean, select: () => void): void {
  if (alreadySelected) {
    (event.currentTarget as HTMLInputElement).checked = true
    return
  }
  select()
}
