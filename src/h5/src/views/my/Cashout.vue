<template>
  <div class="cashout-page">
    <van-nav-bar :title="$t('co.title')" left-arrow @click-left="$router.back()" />
    <div class="content">
      <!-- 报价卡 -->
      <div class="quote-card">
        <div class="q-row"><span>{{ $t('co.prize_cash') }}</span><b>{{ fmt(quote.prize_cash) }}</b></div>
        <div class="q-row"><span>{{ $t('co.fee') }}</span><b :class="{ free: quote.fee_mx === 0 }">{{ quote.fee_mx === 0 ? 'GRATIS (primer retiro)' : fmt(quote.fee_mx) }}</b></div>
        <div class="q-row"><span>{{ $t('co.min') }}</span><b>{{ fmt(quote.min_mx) }}</b></div>
        <div class="q-row"><span>ETA</span><b>{{ quote.eta }}</b></div>
      </div>

      <van-field v-model="amount" type="number" :label="$t('co.amount')" :placeholder="String(quote.min_mx || 20000)" />
      <van-field v-model="clabe" maxlength="18" :label="$t('co.clabe')" placeholder="0021 8000 0000 0000 09" />
      <van-field v-model="clabeName" :label="$t('co.name')" placeholder="Titular de la cuenta" />
      <div class="hint">{{ $t('co.clabe_hint') }}</div>

      <van-button type="success" block class="btn" :loading="loading" @click="submit">{{ $t('co.submit') }}</van-button>
      <van-button plain block class="mt" to="/cashout/log">{{ $t('co.view_log') }}</van-button>
    </div>
  </div>
</template>

<script>
// 提现页（任务卡 K04 / M2 / API-B §1）：报价→校验→申请；423 KYC 引导
import api from '../../utils/api'
import { showToast } from 'vant'

export default {
  name: 'CashoutPage',
  data() { return { quote: { fee_mx: 1500, min_mx: 20000, prize_cash: 0, eta: '1-2h' }, amount: '', clabe: '', clabeName: '', loading: false } },
  async mounted() {
    try {
      const r = await api.get('/user/cashout_quote')
      this.quote = r.data
    } catch (e) { /* interceptor */ }
  },
  methods: {
    fmt(cents) { return 'MX$' + (Number(cents || 0) / 100).toFixed(2) },
    clabeValid(c) {
      if (!/^\d{18}$/.test(String(c || ''))) return false
      const w = [3, 7, 1]
      let sum = 0
      for (let i = 0; i < 17; i++) sum += (Number(c[i]) * w[i % 3]) % 10
      return (10 - (sum % 10)) % 10 === Number(c[17])
    },
    async submit() {
      const amount = Number(this.amount)
      if (!Number.isInteger(amount) || amount < (this.quote.min_mx || 20000)) { showToast(this.$t('co.err_min')); return }
      if (!this.clabeValid(this.clabe)) { showToast(this.$t('co.err_clabe')); return }
      if (!this.clabeName.trim()) { showToast(this.$t('co.err_name')); return }
      this.loading = true
      try {
        const r = await api.post('/user/cashout', { amount_mx: amount, clabe: this.clabe, clabe_name: this.clabeName.trim() })
        if (r.code === 200) {
          showToast(this.$t('co.success'))
          this.$router.push('/cashout/log')
        } else if (r.code === 423) {
          showToast(this.$t('co.kyc_required'))
        } else {
          showToast(r.msg)
        }
      } catch (e) { /* interceptor */ }
      this.loading = false
    },
  },
}
</script>

<style scoped>
.content { padding: 12px; }
.quote-card { background: linear-gradient(160deg, #16a34a, #22c55e); color: #fff; border-radius: 12px; padding: 14px; margin-bottom: 12px; }
.q-row { display: flex; justify-content: space-between; font-size: 13px; padding: 4px 0; }
.q-row .free { color: #fde047; }
.hint { font-size: 11px; color: #999; padding: 4px 16px; }
.btn { margin-top: 14px; }
.mt { margin-top: 10px; }
</style>
