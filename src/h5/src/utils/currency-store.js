// currency-store.js — 前台活动币种上下文（F02/D-F2）
// 优先级：接口字段（wallet.currency / fair-list.currency）> 全局 store > MXN 兜底
// refreshCurrency：登录态取 wallet.currency；匿名取 region-policy → 国别映射
import api from './api'
import { setActiveCurrency, getActiveCurrency, COUNTRY_CURRENCY } from './money'

export { setActiveCurrency, getActiveCurrency }

export async function refreshCurrency() {
  try {
    if (localStorage.getItem('token')) {
      const w = await api.get('/member/wallet')
      if (w && w.data && w.data.currency) return setActiveCurrency(w.data.currency)
    }
  } catch (e) { /* 未登录/接口失败走匿名分支 */ }
  try {
    const r = await api.get('/track/region-policy')
    const region = r && r.data && r.data.region
    if (region && COUNTRY_CURRENCY[region]) return setActiveCurrency(COUNTRY_CURRENCY[region])
  } catch (e) { /* 保持当前 */ }
  return getActiveCurrency()
}
