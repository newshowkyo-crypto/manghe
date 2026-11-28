import axios from 'axios'
import { showToast } from 'vant'
import { i18n, getLocale } from './i18n'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  timeout: 10000
})

// 请求拦截器：添加 token 和 lang
api.interceptors.request.use(config => {
  const token = localStorage.getItem('token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  // 语言与界面 i18n 保持一致（首访按 geo 国别探测，缺省 es-MX）。
  // 原硬编码兜底 'zh-CN' 会让首访用户拿到中文内容（original.js 按 lang 返回多语言数据）
  config.params = { ...config.params, lang: getLocale() }
  return config
})

// 响应拦截器
api.interceptors.response.use(
  response => response.data,
  error => {
    // L65（G-97）：技术码留日志不外显（收口决策）——toast 只出人话
    console.error('[api]', error.response?.status || '-', error.config?.url || '-', error.response?.data?.msg || error.message || '')
    // L65：断网（离线）可行动提示优先
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      showToast(i18n.global.t('error_offline'))
      return Promise.reject(Object.assign(error, { handled: true }))
    }
    if (error.response?.status === 401) {
      const h = error.config?.headers
      const hadToken = !!(h && (h.Authorization || (typeof h.get === 'function' && h.get('Authorization'))))
      // 游客态 401（请求未带 token）：页面侧一律按「拦截器已处理」写空 catch，这里必须给出反馈并引导登录，
      // 否则游客点「签到 / 报名 / 创建对战 / 出金」等按钮后毫无反应。
      // 同样走 hash 路由内跳转、目标固定是登录页，不会回到触发 401 的页面，不构成循环；
      // 页面挂载时自动发出的需登录请求，一律在调用方加「未登录不发」守卫，免得游客一进页面就被带走
      if (!hadToken) {
        error.guest = true; error.handled = true // guest 标记：页面据此区分「未登录」与「网络错误」；N28 handled=拦截器已提示
        if (!window.location.hash.startsWith('#/login')) {
          showToast(i18n.global.t('common.login_required'))
          window.location.hash = '#/login'
        }
        return Promise.reject(error)
      }
      // 登录态失效：清 token + hash 路由内跳登录页。
      // 禁止整页跳 pathname '/login'——本项目是 hash 路由：整页跳转会丢弃投放参数（pixel_ID/adType/random），
      // 且游客态下首页接口 401 → 跳转 → 回首页 → 再 401 会形成无限刷新循环
      localStorage.removeItem('token')
      if (!window.location.hash.startsWith('#/login')) {
        showToast(i18n.global.t('common.login_required'))
        window.location.hash = '#/login'
      }
      return Promise.reject(Object.assign(error, { handled: true }))
    }
    // L65：状态码分档——410 退役/403 禁止/422 校验/500 服务器各自西语可行动提示（缺键回落 network_error）
    const status = error.response?.status
    const statusKey = { 403: 'error_403', 410: 'error_410', 422: 'error_422', 500: 'error_500' }[status]
    showToast(userFacingMsg(error.response?.data?.msg, statusKey || 'common.network_error'))
    // N28：给 reject 出去的错误打「拦截器已提示」标记——页面 catch 据此不再弹第二次
    return Promise.reject(Object.assign(error, { handled: true }))
  }
)

/** 面向用户的错误文案：后端 msg 可能是中文技术文案（上游旧接口的「订单不存在」等），
 *  或是「ERR_XXX」样式的技术码（登录 / 短信接口以 HTTP 200 + 业务码返回，不走上面的错误分支）——
 *  含 CJK、整体是技术码或缺失时改用界面语言的通用提示，不向用户直弹看不懂的文案；
 *  「ERR_XXX: 说明」只留冒号后的说明；
 *  axios 的英文内部文案（Network Error / timeout of …ms exceeded / Request failed with status code …）
 *  同样换兜底——经它转一道还是英文（N28）。 */
export function userFacingMsg(raw, fallbackKey = 'common.network_error') {
  if (typeof raw !== 'string' || !raw.trim()) return i18n.global.t(fallbackKey)
  const text = raw.trim()
  // 「ERR_XXX: 说明」只留冒号后的说明；整体是技术码（含冒号后为空的「ERR_XXX:」）的不外显
  const withNote = text.match(/^ERR_[A-Z0-9_]+\s*:\s*(.+)$/i)
  if (withNote) return userFacingMsg(withNote[1], fallbackKey) // 说明本身可能含中文
  if (/[\u4e00-\u9fff]/.test(text)) return i18n.global.t(fallbackKey)
  if (/^ERR_[A-Z0-9_]+\s*:?\s*$/i.test(text) || /^[A-Z][A-Z0-9_]{4,}$/.test(text)) return i18n.global.t(fallbackKey)
  // axios 的英文内部文案不外显（N28 需求 2）
  if (/^Network Error$|^timeout of \d+ms exceeded$|^Request failed with status code \d+$/.test(text)) return i18n.global.t(fallbackKey)
  return text
}

export default api
