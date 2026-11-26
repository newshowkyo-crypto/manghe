import { defineStore } from 'pinia'
import api from '../utils/api'
import { setLocale } from '../utils/i18n'

export const useUserStore = defineStore('user', {
  state: () => ({
    token: localStorage.getItem('token') || '',
    userInfo: null,
    locale: localStorage.getItem('locale') || 'zh-CN'
  }),
  
  getters: {
    isLoggedIn: (state) => !!state.token
  },
  
  actions: {
    async login(mobile, password) {
      const res = await api.post('/auth/login', { mobile, password })
      // 失败时接口返回 HTTP 200 + 业务码（data 为 null）：此前直接取 res.data.token 抛的是 TypeError，
      // 被登录页的空 catch 吞掉，登录失败没有任何提示。改为抛出带业务码与后端文案的错误
      if (!res.data || !res.data.token) throw Object.assign(new Error(res.msg || ''), { code: res.code })
      this.token = res.data.token
      this.userInfo = res.data.user
      localStorage.setItem('token', this.token)
      return res
    },
    
    async register(mobile, password, invite_code) {
      const res = await api.post('/auth/register', { mobile, password, invite_code })
      if (!res.data || !res.data.token) throw Object.assign(new Error(res.msg || ''), { code: res.code })
      this.token = res.data.token
      this.userInfo = res.data.user
      localStorage.setItem('token', this.token)
      return res
    },
    
    async fetchProfile() {
      const res = await api.get('/auth/profile')
      this.userInfo = res.data
      return res
    },
    
    setLocale(locale) {
      this.locale = locale
      localStorage.setItem('locale', locale)
      setLocale(locale)
    },
    
    logout() {
      this.token = ''
      this.userInfo = null
      localStorage.removeItem('token')
    }
  }
})
