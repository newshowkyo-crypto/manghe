import axios from 'axios'
import { ElMessage } from 'element-plus'

const api = axios.create({
  baseURL: import.meta.env.VITE_ADMIN_API_BASE_URL || '/admin',
  timeout: 15000
})

api.interceptors.request.use(config => {
  const token = localStorage.getItem('admin_token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

api.interceptors.response.use(
  response => {
    if (response.config?.responseType === 'blob') return response
    const body=response.data
    if ([0,1,200].includes(body?.code)) return body
    const message=body?.msg || 'Request failed'
    ElMessage.error(message)
    if(body?.code===401){localStorage.removeItem('admin_token');window.location.href='/login'}
    return Promise.reject(Object.assign(new Error(message),{businessCode:body?.code}))
  },
  error => {
    const msg = error.response?.data?.msg || 'Network error'
    ElMessage.error(msg)
    if (error.response?.status === 401) {
      localStorage.removeItem('admin_token')
      window.location.href = '/login'
    }
    return Promise.reject(error)
  }
)

export default api
