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
    if (error.response?.status === 401) {
      const h = error.config?.headers
      const hadToken = !!(h && (h.Authorization || (typeof h.get === 'function' && h.get('Authorization'))))
      // 游客态 401（请求未带 token）= 正常流程：静默交给调用方（首页活动组件等依赖此语义），不弹窗不跳转
      if (!hadToken) { error.guest = true; return Promise.reject(error) } // guest 标记：页面据此区分「未登录」与「网络错误」
      // 登录态失效：清 token + hash 路由内跳登录页。
      // 禁止整页跳 pathname '/login'——本项目是 hash 路由：整页跳转会丢弃投放参数（pixel_ID/adType/random），
      // 且游客态下首页接口 401 → 跳转 → 回首页 → 再 401 会形成无限刷新循环
      localStorage.removeItem('token')
      if (!window.location.hash.startsWith('#/login')) {
        showToast(i18n.global.t('common.login_required'))
        window.location.hash = '#/login'
      }
      return Promise.reject(error)
    }
    showToast(userFacingMsg(error.response?.data?.msg))
    return Promise.reject(error)
  }
)

/** 面向用户的错误文案：后端 msg 可能是中文技术文案（sanitizeError「服务器内部错误」/上游旧接口的「订单不存在」等），
 *  axios 的 error.message 是英文技术原文（timeout of 10000ms exceeded…）——
 *  含 CJK 或缺失时改用界面语言的通用提示，不向用户直弹看不懂的文案 */
export function userFacingMsg(raw, fallbackKey = 'common.network_error') {
  return (typeof raw === 'string' && raw.trim() && !/[\u4e00-\u9fff]/.test(raw)) ? raw : i18n.global.t(fallbackKey)
}

export default api
