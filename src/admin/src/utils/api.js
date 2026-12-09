import axios from 'axios'
import { ElMessage } from 'element-plus'

const api = axios.create({
  baseURL: import.meta.env.VITE_ADMIN_API_BASE_URL || '/admin',
  timeout: 15000
})

// V07（LOOP-V）：后台 API 消息中文化映射（西语/ERR_XXX → 中文；未命中原样透传）
import { adminMsgZh } from './admin-msg-zh'

function redirectToLogin() {
  localStorage.removeItem('admin_token')
  const loginPath = (import.meta.env.BASE_URL || '/') + 'login'
  if (window.location.pathname !== loginPath) window.location.assign(loginPath)
}

api.interceptors.request.use(config => {
  const token = localStorage.getItem('admin_token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

api.interceptors.response.use(
  response => {
    if (response.config?.responseType === 'blob') {
      // N46：二进制响应原样放行（Blob 直接可用）；若服务端实际回了 JSON 错误体，拒绝并提示，不存成文件
      const headers = response.headers || {}
      let ct = ''
      try { ct = String(typeof headers.get === 'function' ? (headers.get('content-type') || '') : (headers['content-type'] || '')) } catch { ct = '' }
      const looksJson = /application\/json/i.test(ct)
        || (response.data && typeof response.data.text === 'function' && !(response.data instanceof Blob) && !response.data.type)
      if (looksJson) {
        return Promise.resolve(response.data && response.data.text ? response.data.text() : Promise.resolve('')).then((text) => {
          let body = null
          try { body = JSON.parse(text) } catch { body = null }
          const message = adminMsgZh((body && body.msg) || '') || '请求失败'
          ElMessage.error(message)
          return Promise.reject(Object.assign(new Error(message), { businessCode: body && body.code }))
        })
      }
      return response
    }
    const body=response.data
    if ([0,1,200].includes(body?.code)) return body
    const message=adminMsgZh(body?.msg) || '请求失败'
    ElMessage.error(message)
    if (body?.code === 401) redirectToLogin()
    return Promise.reject(Object.assign(new Error(message),{businessCode:body?.code}))
  },
  error => {
    const msg = adminMsgZh(error.response?.data?.msg) || '网络错误'
    ElMessage.error(msg)
    if (error.response?.status === 401) redirectToLogin()
    return Promise.reject(error)
  }
)

// N46：带令牌下载二进制（CSV/ZIP），触发浏览器下载后释放对象 URL；JSON 错误体由拦截器拒绝并提示，不落文件
export async function downloadFile(url, filename, options = {}) {
  const resp = await api.get(url, { responseType: 'blob', params: options.params })
  const blob = resp.data instanceof Blob ? resp.data : new Blob([resp.data])
  const objUrl = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = objUrl
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(objUrl)
  return blob
}

export default api
