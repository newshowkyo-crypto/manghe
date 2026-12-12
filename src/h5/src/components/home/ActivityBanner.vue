<template>
  <div class="act-banner" v-if="visible">
    <div class="paid-line" v-if="paidToday > 0">
      <van-icon name="gold-coin-o" /> {{ mxMoney(paidToday) }} pagados hoy
    </div>
    <div class="entries">
      <button type="button" class="entry" @click="go('/campaign/signin')"><van-icon name="calendar-o" /> {{ $t('home.mx_act_signin') }}</button>
      <button type="button" class="entry" :class="{ hot: rainSoon }" @click="go('/campaign/box_rain')"><van-icon name="gift-o" /> {{ rainText }}</button>
      <button type="button" class="entry" @click="go('/pay/mx')"><van-icon name="balance-pay" /> {{ $t('home.mx_act_recharge') }}</button>
    </div>
  </div>
</template>

<script>
// 活动入口横幅（任务卡 K01 / M19#8 金额贴纸）：paid_today 真数据（0 隐藏）；box_rain :00/:30 亮起
import api from '../../utils/api'

export default {
  name: 'ActivityBanner',
  data() { return { paidToday: 0, rainSoon: false, timer: null } },
  computed: {
    rainText() { return this.rainSoon ? this.$t('home.mx_act_rain_now') : this.$t('home.mx_act_rain') },
    visible() { return this.paidToday > 0 || true }, // 活动入口恒显；金额行按真数据
  },
  async mounted() {
    // 「今日已付」接口需登录：游客不发请求（原为发请求拿 401 后隐藏金额行）
    if (localStorage.getItem('token')) {
      try {
        const r = await api.get('/campaign/paid_today')
        this.paidToday = (r.data && r.data.paid_today_mx) || 0
      } catch (e) { /* 失败不拦 */ }
    }
    this.checkRain()
    this.timer = setInterval(this.checkRain, 15000)
  },
  beforeUnmount() { clearInterval(this.timer) },
  methods: {
    checkRain() {
      const m = new Date().getMinutes()
      this.rainSoon = m === 0 || m === 30 // 整点/半点窗口亮起（K14 半随机时刻上线后改读 schedule）
    },
    go(path) { this.$router.push(path) },
  },
}
</script>

<style scoped>
.act-banner { background: var(--bg-card-solid); border-radius: 12px; margin: 0 12px 12px; padding: 12px 14px; }
.paid-line { display: flex; align-items: center; gap: 4px; color: var(--success); font-weight: 800; font-size: 14px; margin-bottom: 8px; font-variant-numeric: tabular-nums; }
.entries { display: flex; gap: 8px; }
/* 入口卡（设计稿 P1）：软底 + 图标在上、文案在下；三入口路由与图标名不变 */
.entry { border: 0; min-width: 0; overflow-wrap: anywhere; flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; min-height: 56px; text-align: center; background: var(--bg-subtle); border-radius: 12px; padding: 10px 4px; font-size: 12px; font-weight: 600; color: var(--text-primary); cursor: pointer; }
.entry .van-icon { font-size: 18px; color: var(--brand-primary-text); }
.entry.hot .van-icon { color: inherit; }
.entry.hot { background: var(--danger-light); color: var(--danger); animation: pulse 1.2s infinite; }
@keyframes pulse { 50% { opacity: .6; } }
</style>
