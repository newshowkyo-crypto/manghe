/**
 * 原版 API 适配层客户端
 *
 * 协议：{code:1,msg,data} / {code:0,msg,data,url,wait}
 * 路径：/api/<controller>/<action>?lang=<locale>
 */
import axios from 'axios'
import { showToast } from 'vant'
import { i18n, getLocale } from './i18n'
import { userFacingMsg } from './api'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  timeout: 15000
})

// 请求拦截器：添加 lang 和 token（R4-P1-05: 统一使用界面 i18n 当前语言）
api.interceptors.request.use(config => {
  config.params = { ...config.params, lang: getLocale() }
  const token = localStorage.getItem('token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

// 响应拦截器：统一协议适配（R4-P1-05: 支持 code 1/200 成功）
api.interceptors.response.use(
  response => {
    const { code, msg, data } = response.data
    // 原版协议 code=1 或内部协议 code=200 都视为成功
    if (code === 1 || code === 200) {
      return data !== undefined ? data : response.data
    }
    if (code === 401) {
      // 与 utils/api.js 同语义：游客态（请求未带 token）401 静默；登录态失效才清 token 并 hash 路由内跳登录
      // （禁止整页跳 pathname '/login'：hash 路由下会丢投放参数并造成游客无限刷新循环）
      // Error message 不带后端中文原文（「未登录」「登录状态已失效…」）：游客态留空让页面走自身本地化兜底
      const h = response.config?.headers
      const hadToken = !!(h && (h.Authorization || (typeof h.get === 'function' && h.get('Authorization'))))
      if (!hadToken) return Promise.reject(Object.assign(new Error(''), { businessCode: 401, guest: true }))
      localStorage.removeItem('token')
      if (!window.location.hash.startsWith('#/login')) {
        showToast(i18n.global.t('common.login_required'))
        window.location.hash = '#/login'
      }
      return Promise.reject(Object.assign(new Error(i18n.global.t('common.login_required')), { businessCode: 401 }))
    }
    // 上游旧接口的 msg 已收口为西语或技术码（N27/G-61）→ 经 userFacingMsg 后装进 Error；
    // 页面 catch 弹 e.message 时拿到的是本地化文案（N28），handled 标记表示拦截器已提示过
    showToast(userFacingMsg(msg, 'common.operation_fail'))
    return Promise.reject(Object.assign(new Error(userFacingMsg(msg, 'common.operation_fail')), { businessCode: code, handled: true }))
  },
  error => {
    showToast(userFacingMsg(error.response?.data?.msg))
    return Promise.reject(Object.assign(error, { handled: true }))
  }
)

export default api
