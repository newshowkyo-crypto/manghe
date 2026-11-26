// Preserve real identifiers from the original query-based URLs.
export function legacyDetail(name, keys) {
  return to => {
    const value = keys.map(key => to.query[key]).find(v => typeof v === 'string' && /^[1-9]\d*$/.test(v))
    return { name, params: { id:value || '0' }, query:to.query }
  }
}
export function legacyAddress(to) {
  const id=to.query.id
  return { name:'addressEdit',params:{id:typeof id==='string' && /^[1-9]\d*$/.test(id)?id:undefined},query:to.query }
}
