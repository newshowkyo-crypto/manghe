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

      <van-field v-model="amount" type="text" inputmode="decimal" :label="$t('co.amount')" :placeholder="fmt(quote.min_mx || 20000)" />
      <div class="amount-hint">{{ $t('co.amount_hint', { min: fmt(quote.min_mx || 20000), fee: fmt(quote.fee_mx || 0) }) }}</div>
      <!-- F03：按国账号输入（MX=CLABE 18 位；CO=Nequi 手机；CL=RUT；PE=CCI 20 位） -->
      <van-field v-if="cur === 'MXN'" v-model="account" maxlength="18" :label="$t('co.clabe')" placeholder="0021 8000 0000 0000 09" />
      <van-field v-else-if="cur === 'COP'" v-model="account" maxlength="13" :label="$t('co.account_nequi')" placeholder="300 123 4567" />
      <van-field v-else-if="cur === 'CLP'" v-model="account" maxlength="12" :label="$t('co.account_rut')" placeholder="76.543.210-3" />
      <van-field v-else v-model="account" maxlength="20" :label="$t('co.account_cci')" placeholder="00238100012345678901" />
      <van-field v-model="clabeName" :label="$t('co.name')" placeholder="Titular de la cuenta" />
      <div class="hint">{{ cur === 'MXN' ? $t('co.clabe_hint') : $t('co.account_hint_' + cur) }}</div>

      <van-button type="success" block class="btn" :loading="loading" @click="submit">{{ $t('co.submit') }}</van-button>
      <van-button plain block class="mt" to="/cashout/log">{{ $t('co.view_log') }}</van-button>
      <div class="hint" style="margin-top: 8px">
        <router-link style="color: var(--info)" to="/info/protocol/purchase_shipping">{{ $t('co.legal_link') }}</router-link>
      </div>
    </div>
  </div>
</template>

<script>
// 提现页（任务卡 K04 / M2 / API-B §1）：报价→校验→申请；423 KYC 引导
// F03：按国账号输入四态（权威校验在后端四国校验器——前端仅形态提示，MX 模37 保留）
import api, { userFacingMsg } from '../../utils/api'
import { showToast, showConfirmDialog } from 'vant'
import { fmtMinor, majorToMinor, getActiveCurrency } from '../../utils/money'
import { refreshCurrency } from '../../utils/currency-store'

const FORM = {
  MXN: { min: 18, max: 18, re: /^\d{18}$/, err: 'co.err_clabe' },
  COP: { min: 10, max: 13, re: /^[\d\s+]{10,13}$/, err: 'co.err_clabe' },
  CLP: { min: 8, max: 12, re: /^[\d.kK.\-\s]{8,12}$/, err: 'co.err_clabe' },
  PEN: { min: 20, max: 20, re: /^\d{20}$/, err: 'co.err_clabe' },
}

export default {
  name: 'CashoutPage',
  data() { return { quote: { fee_mx: 1500, min_mx: 20000, prize_cash: 0, eta: '1-2h' }, amount: '', account: '', clabeName: '', loading: false } },
  computed: {
    cur() { return getActiveCurrency() },
    form() { return FORM[this.cur] || FORM.MXN },
  },
  async mounted() {
    await refreshCurrency().catch(() => {}) // F03：刷新活动币种（wallet.currency）
    try {
      const r = await api.get('/user/cashout_quote')
      this.quote = r.data
    } catch (e) { /* interceptor */ }
  },
  methods: {
    fmt(cents) { return fmtMinor(cents) },
    // MX 模37 保留（权威在后端）；非 MX 仅形态提示
    accountValid(c) {
      if (this.cur === 'MXN') {
        if (!/^\d{18}$/.test(String(c || ''))) return false
        const w = [3, 7, 1]
        let sum = 0
        for (let i = 0; i < 17; i++) sum += (Number(c[i]) * w[i % 3]) % 10
        return (10 - (sum % 10)) % 10 === Number(c[17])
      }
      const f = this.form
      const s = String(c || '')
      return s.length >= f.min && s.length <= f.max && f.re.test(s)
    },
    async submit() {
      const amount = majorToMinor(this.cur, this.amount)
      if (amount === null) { showToast(this.$t('co.err_invalid')); return }
      if (amount < (this.quote.min_mx || 20000)) { showToast(this.$t('co.err_min', { min: this.fmt(this.quote.min_mx || 20000) })); return }
      if (!this.accountValid(this.account)) { showToast(this.$t(this.form.err)); return }
      if (!this.clabeName.trim()) { showToast(this.$t('co.err_name')); return }
      this.loading = true
      try {
        const r = await api.post('/user/cashout', { amount_mx: amount, clabe: this.account, clabe_name: this.clabeName.trim() })
        if (r.code === 200) {
          showToast(this.$t('co.success'))
          this.$router.push('/cashout/log')
        } else if (r.code === 423) {
          showConfirmDialog({ title: this.$t('kyc.title'), message: this.$t('co.kyc_required'), confirmButtonText: this.$t('kyc.submit') }).then(() => this.$router.push('/kyc')).catch(() => {})
        } else {
          showToast(userFacingMsg(r.msg, 'common.operation_fail'))
        }
      } catch (e) { /* interceptor */ }
      this.loading = false
    },
  },
}
</script>

<style scoped>
.cashout-page { min-height: 100vh; background: var(--bg-page); }
.content { padding: 12px; }
.quote-card { background: var(--bg-card-solid); color: var(--text-primary); border-radius: 14px; padding: 12px 16px; margin-bottom: 16px; }
.q-row { display: flex; gap: 12px; justify-content: space-between; font-size: 14px; line-height: 1.5; padding: 5px 0; }
.q-row span { color: var(--text-secondary); }
.q-row b { text-align: end; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.q-row:first-child { border-bottom: 1px solid var(--divider); margin-bottom: 6px; padding-bottom: 12px; align-items: center; flex-wrap: wrap; }
.q-row:first-child b { font-size: 22px; }
.q-row .free { color: var(--success); }
.content :deep(.van-field) { flex-direction: column; border-radius: 12px; gap: 4px; }
.content :deep(.van-field__label) { width: auto; font-weight: 600; }
.amount-hint, .hint { font-size: 13px; line-height: 1.5; color: var(--text-secondary); padding: 6px 8px 14px; }
.btn { margin-top: 14px; }
.mt { margin-top: 10px; }
</style>
