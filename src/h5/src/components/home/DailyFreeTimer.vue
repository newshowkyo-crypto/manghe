<template>
  <div class="df-card" v-if="!loggedIn">
    <div class="df-left">
      <!-- 游客态三处此前缺失 $t（模板里只剩裸键名字符串，首页直接显示 home.df_freebox_title 等内部键名） -->
      <div class="df-title">🎁 {{ $t('home.df_freebox_title') }}</div>
      <div class="df-sub">{{ $t('home.df_login_cta') }}</div>
    </div>
    <van-button size="small" type="primary" round @click="$router.push('/login')">{{ $t('common.login_required') }}</van-button>
  </div>
  <div class="df-card" v-else-if="loggedIn">
    <div class="df-left">
      <div class="df-title">🎁 {{ $t('home.df_freebox_title') }}</div>
      <div class="df-sub">{{ freeboxDone ? $t('home.df_freebox_done') : $t('home.df_freebox_sub') }}</div>
      <div class="df-sub small">⏱ {{ $t('home.df_dwell') }}: {{ dwell }}s / 30s</div>
    </div>
    <div class="df-right">
      <van-button size="small" type="primary" round :disabled="freeboxDone" :loading="loadingFb" @click="claimFreebox">
        {{ freeboxDone ? '✓' : $t('home.df_claim') }}
      </van-button>
      <van-button size="small" plain round :disabled="dwell < 30 || dailyDone" :loading="loadingDf" @click="claimDaily">
        {{ dailyDone ? '✓' : $t('home.df_daily_claim') }}
      </van-button>
    </div>
  </div>
</template>

<script>
// 免费活动触发点（任务卡 K05）：freebox（device 日频控，后端裁决）+ daily_free_box（停留 30s）
import api from '../../utils/api'
import { showToast } from 'vant'

export default {
  name: 'DailyFreeTimer',
  data() { return { loggedIn: false, dwell: 0, timer: null, freeboxDone: false, dailyDone: false, loadingFb: false, loadingDf: false } },
  async mounted() {
    this.loggedIn = !!localStorage.getItem('token')
    if (!this.loggedIn) return
    document.addEventListener('visibilitychange', this.onVisibility)
    this.timer = setInterval(() => {
      if (document.visibilityState === 'visible') this.dwell++
    }, 1000)
    // 今日已领态（本地记忆，权威在后端频控）
    const today = new Date().toISOString().slice(0, 10)
    this.freeboxDone = localStorage.getItem('fb_done') === today
    this.dailyDone = localStorage.getItem('df_done') === today
  },
  beforeUnmount() {
    clearInterval(this.timer)
    document.removeEventListener('visibilitychange', this.onVisibility)
  },
  methods: {
    onVisibility() { /* 计时器内已按可见性暂停 */ },
    deviceFp() {
      let fp = localStorage.getItem('mx_device_fp')
      if (!fp) { fp = 'fp-' + Math.random().toString(36).slice(2, 10); localStorage.setItem('mx_device_fp', fp) }
      return fp
    },
    async claimFreebox() {
      this.loadingFb = true
      try {
        const r = await api.post('/campaign/join', { key: 'freebox', device_fp: this.deviceFp() })
        if (r.data && r.data.ok) {
          this.freeboxDone = true
          localStorage.setItem('fb_done', new Date().toISOString().slice(0, 10))
          showToast('🎁 +' + this.mxMoney(r.data.granted || 0))
        } else {
          showToast(r.data && r.data.reason === 'daily_device_limit' ? this.$t('home.df_already') : this.$t('common.operation_fail'))
          if (r.data && r.data.reason === 'daily_device_limit') this.freeboxDone = true
        }
      } catch (e) { /* interceptor */ }
      this.loadingFb = false
    },
    async claimDaily() {
      this.loadingDf = true
      try {
        const r = await api.post('/campaign/join', { key: 'daily_free_box', dwell_seconds: Math.min(600, Math.max(0, this.dwell)) })
        if (r.data && r.data.ok) {
          this.dailyDone = true
          localStorage.setItem('df_done', new Date().toISOString().slice(0, 10))
          showToast('🎁 +' + this.mxMoney(r.data.granted || 0))
        } else {
          showToast(r.data && r.data.reason === 'dwell_invalid' ? this.$t('home.df_dwell_short') : this.$t('home.df_already'))
        }
      } catch (e) { /* interceptor */ }
      this.loadingDf = false
    },
  },
}
</script>

<style scoped>
.df-card { background: var(--bg-card-solid); border-radius: 12px; margin: 0 12px 12px; padding: 12px 14px; display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.df-title { font-weight: 800; font-size: 14px; color: var(--text-primary); }
.df-sub { font-size: 12px; color: var(--text-secondary); margin-top: 2px; }
.df-sub.small { color: var(--text-secondary); }
.df-right { display: flex; flex-direction: column; gap: 6px; }
</style>
