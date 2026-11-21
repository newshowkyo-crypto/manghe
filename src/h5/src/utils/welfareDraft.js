// The draft stores only selected prize IDs; the API checks ownership and status again.
export const selectionKey = 'v6-welfare-prize-selection'
export function selectedPrizeIds() {
  try { const value=JSON.parse(sessionStorage.getItem(selectionKey)||'[]');return Array.isArray(value)?value.filter(Number.isSafeInteger).slice(0,10):[] } catch { return [] }
}
