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
      this.token = res.data.token
      this.userInfo = res.data.user
      localStorage.setItem('token', this.token)
      return res
    },
    
    async register(mobile, password, invite_code) {
      const res = await api.post('/auth/register', { mobile, password, invite_code })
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
