/**
 * 原版 API 适配层客户端
 *
 * 协议：{code:1,msg,data} / {code:0,msg,data,url,wait}
 * 路径：/api/<controller>/<action>?lang=<locale>
 */
import axios from 'axios'
import { showToast } from 'vant'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  timeout: 15000
})

// 请求拦截器：添加 lang 和 token（R4-P1-05: 统一使用 v6_locale）
api.interceptors.request.use(config => {
  const locale = localStorage.getItem('v6_locale') || 'zh-CN'
  config.params = { ...config.params, lang: locale }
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
      localStorage.removeItem('token')
      showToast(msg || 'Please login first')
      window.location.href = '/login'
      return Promise.reject(new Error(msg))
    }
    showToast(msg || 'Request failed')
    return Promise.reject(Object.assign(new Error(msg), { businessCode: code }))
  },
  error => {
    const msg = error.response?.data?.msg || error.message || 'Network error'
    showToast(msg)
    return Promise.reject(error)
  }
)

export default api
