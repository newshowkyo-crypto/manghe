// New orders carry an explicit amount contract. Legacy mixed-unit rows need provenance review.
export function formatOrderMoney(value, order, unknown = '—') {
  if (order?.amount_unit !== 'minor' || !Number.isSafeInteger(value) || !/^[A-Z]{3}$/.test(order.currency || '')) return unknown
  const decimals = new Intl.NumberFormat('en', { style:'currency', currency:order.currency }).resolvedOptions().maximumFractionDigits
  return new Intl.NumberFormat(undefined, { style:'currency', currency:order.currency }).format(value / 10 ** decimals)
}
