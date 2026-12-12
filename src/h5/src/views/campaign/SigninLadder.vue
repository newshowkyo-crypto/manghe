<template>
  <div class="sg-page">
    <van-nav-bar :title="$t('nav.signin_ladder')" left-arrow @click-left="$router.back()" />
    <div class="sg-body">
      <div class="streak">Racha: <b>{{ streak }}</b> día(s)</div>
      <div class="steps">
        <div v-for="n in 7" :key="n" class="step" :class="{ done: n <= streak, reward: n === 7 }">{{ n === 7 ? fmtMinor(5000) : 'Día ' + n }}</div>
      </div>
      <van-button type="primary" block :disabled="done" :loading="loading" @click="signin">{{ done ? 'Ya registraste hoy' : 'Registrar hoy' }}</van-button>
    </div>
  </div>
</template>

<script>
import api from '../../utils/api'
import { fmtMinor } from '../../utils/money' // N33：金额经币种格式化
import { showToast } from 'vant'

export default {
  name: 'SigninLadder',
  data() { return { streak: 0, done: false, loading: false } },
  async mounted() {
    // 接口需登录：游客不发请求（原为发请求拿 401）；活动规则对游客可见，点「签到」时由拦截器引导登录
    if (!localStorage.getItem('token')) return
    try {
      const r = await api.get('/campaign/list')
      const sg = (r.data.campaigns || []).find((c) => c.key === 'signin_ladder')
      if (sg && sg.joined) this.done = true
    } catch (e) { /* ignore */ }
  },
  methods: {
    fmtMinor,
    async signin() {
      this.loading = true
      try {
        const r = await api.post('/campaign/signin')
        if (r.data && r.data.ok) {
          this.streak = r.data.streak
          if (r.data.streak >= 7) showToast('¡' + fmtMinor(5000) + ' acreditado!')
          else showToast('Día ' + r.data.streak)
          this.done = true
        } else {
          showToast(r.data && r.data.reason === 'already_today' ? 'Ya registraste hoy' : 'Intenta mañana')
        }
      } catch (e) { /* interceptor */ }
      this.loading = false
    },
  },
}
</script>

<style scoped>
.sg-page { min-height: 100vh; background: var(--bg-page); }
.sg-body { padding: 16px; }
.streak { font-size: 15px; margin-bottom: 12px; }
.steps { display: grid; grid-template-columns: repeat(auto-fit, minmax(74px, 1fr)); gap: 8px; margin-bottom: 16px; }
.step { background: var(--bg-card-solid); overflow-wrap: anywhere; line-height: 1.5; border: 1px solid var(--border-color-strong); border-radius: 8px; padding: 10px 12px; font-size: 13px; min-width: 64px; text-align: center; }
.step.done { background: var(--c-solid-success); color: #fff; border-color: var(--c-solid-success); }
.step.reward { border-color: var(--brand-primary-text); color: var(--brand-primary-text); font-weight: 800; }
.step.done.reward { color: #fff; }
</style>
