<template>
  <div class="pay-mx">
    <van-nav-bar :title="$t('paymx.title')" left-arrow @click-left="$router.back()" />

    <!-- 通道选择 -->
    <div class="section" v-if="!voucher">
      <div class="section-title">{{ $t('paymx.pick_channel') }}</div>
      <!-- E03：非 MX 用户提示（通道只剩 card/usdt 时展示） -->
      <div class="foreign-note" v-if="channels.length && !channels.find((c) => c.channel === 'spei')">{{ $t('paymx.foreign_note') }}</div>
      <div class="chips">
        <div v-for="c in channels" :key="c.channel" class="chip" :class="{ active: c.channel === channel }" @click="channel = c.channel">
          <span class="chip-name">{{ channelLabel(c.channel) }}</span>
          <span class="chip-limit">{{ limitText(c) }}</span>
        </div>
      </div>

      <div class="section-title">{{ $t('paymx.amount') }}</div>
      <div class="amounts">
        <div v-for="a in amounts" :key="a" class="amount" :class="{ active: amountFen === a }" @click="amountFen = a">
          {{ fmt(a) }}
        </div>
      </div>
      <div class="usd-hint" v-if="usdRate">{{ $t('paymx.usd_hint') }} ≈ USD {{ (amountFen / 100 / usdRate).toFixed(2) }}</div>

      <van-button type="danger" block class="btn" :loading="loading" @click="createQuote">
        {{ $t('paymx.continue') }}
      </van-button>
    </div>

    <!-- SPEI 凭证 -->
    <div class="section voucher" v-if="voucher && voucher.spei">
      <h3>Transferencia SPEI</h3>
      <div class="vrow"><span>CLABE</span><b>{{ voucher.spei.clabe }}</b></div>
      <div class="vrow"><span>Banco</span><b>{{ voucher.spei.bank_label }}</b></div>
      <div class="vrow"><span>Referencia</span><b>{{ voucher.spei.reference }}</b></div>
      <div class="vrow"><span>Beneficiario</span><b>{{ voucher.spei.holder }}</b></div>
      <div class="vrow"><span>{{ $t('paymx.amount') }}</span><b>{{ fmt(voucher.spei.amount_mx) }}</b></div>
      <countdown :until="voucher.spei.expires_at" />
      <van-button size="small" plain @click="copy(voucher.spei.clabe)">{{ $t('common.copy') }} CLABE</van-button>
    </div>

    <!-- OXXO 凭证 -->
    <div class="section voucher" v-if="voucher && voucher.oxxo">
      <h3>OXXO Pay</h3>
      <div class="barcode">{{ voucher.oxxo.barcode }}</div>
      <div class="vrow"><span>{{ $t('paymx.amount') }}</span><b>{{ fmt(voucher.oxxo.amount_mx) }}</b></div>
      <p class="note">{{ voucher.oxxo.note }}</p>
      <countdown :until="voucher.oxxo.expires_at" />
    </div>

    <!-- 卡/USDT 凭证 -->
    <div class="section voucher" v-if="voucher && voucher.card">
      <h3>Tarjeta</h3>
      <p class="note">{{ $t('paymx.card_pending') }}</p>
    </div>
    <div class="section voucher" v-if="voucher && voucher.usdt">
      <h3>USDT (TRC20)</h3>
      <div class="vrow"><span>Dirección</span><b class="addr">{{ voucher.usdt.address }}</b></div>
      <div class="vrow"><span>Monto</span><b>{{ voucher.usdt.amount_usdt }} USDT</b></div>
      <div class="vrow"><span>Red</span><b>{{ voucher.usdt.network }}</b></div>
    </div>

    <!-- 状态轮询 -->
    <div class="section" v-if="payId">
      <van-button block plain type="primary" :loading="polling" @click="checkStatus">
        {{ $t('paymx.check_status') }}
      </van-button>
      <p class="status-line" v-if="statusText">{{ $t('paymx.status') }}: <b>{{ statusText }}</b></p>
    </div>
  </div>
</template>

<script>
// MX 支付页（任务卡 J22）：四通道渲染 + 凭证展示 + 状态轮询（/api/pay/mx/*，J13 契约）
import { showToast } from 'vant'
import api from '../../utils/api'
import Countdown from '../../components/Countdown.vue'

export default {
  name: 'PayMx',
  components: { Countdown },
  data() {
    return {
      channels: [], usdRate: null,
      channel: 'spei', amounts: [10000, 20000, 30000, 50000, 100000],
      amountFen: 20000,
      voucher: null, payId: null, statusText: '', polling: false, loading: false,
    }
  },
  async mounted() {
    try {
      const r = await api.get('/pay/mx/channels')
      this.channels = (r.data.channels || []).filter((c) => c.channel !== undefined)
      this.usdRate = r.data.usd_rate
      if (this.channels.length && !this.channels.find((c) => c.channel === this.channel)) this.channel = this.channels[0].channel
    } catch (e) { /* interceptor */ }
  },
  methods: {
    fmt(fen) { return 'MX$' + (Number(fen || 0) / 100).toLocaleString('es-MX', { minimumFractionDigits: 2 }) },
    channelLabel(c) {
      const map = { spei: 'SPEI', oxxo: 'OXXO efectivo', card: 'Tarjeta', usdt: 'USDT TRC20' }
      return map[c] || c
    },
    limitText(c) { return c.max_mx ? `≤ ${this.fmt(c.max_mx)}` : '—' },
    async createQuote() {
      this.loading = true
      try {
        const r = await api.post('/pay/mx/deposit_quote', { channel: this.channel, amount_mx: this.amountFen })
        if (r.code === 200) {
          this.voucher = r.data
          this.payId = r.data.pay_id
          this.statusText = 'pending'
        }
      } catch (e) { /* interceptor */ }
      this.loading = false
    },
    async checkStatus() {
      if (!this.payId) return
      this.polling = true
      try {
        const r = await api.get('/pay/mx/status', { params: { pay_id: this.payId } })
        this.statusText = r.data.status
        if (r.data.status === 'paid') {
          showToast('¡Recarga exitosa!')
        }
      } catch (e) { /* interceptor */ }
      this.polling = false
    },
    copy(text) {
      navigator.clipboard && navigator.clipboard.writeText(text)
      showToast(this.$t('common.copy_success'))
    },
  },
}
</script>

<style scoped>
.pay-mx { min-height: 100vh; background: #f7f8fa; }
.section { background: #fff; border-radius: 10px; margin: 12px; padding: 14px; }
.section-title { font-weight: 600; margin-bottom: 10px; }
.chips { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
.chip { border: 1px solid #e5e6eb; border-radius: 8px; padding: 8px 12px; display: flex; flex-direction: column; min-width: 108px; }
.chip.active { border-color: #ee0a24; background: #fff1f1; }
.chip-name { font-weight: 600; font-size: 14px; }
.chip-limit { font-size: 12px; color: #999; }
.amounts { display: flex; flex-wrap: wrap; gap: 8px; }
.amount { border: 1px solid #e5e6eb; border-radius: 8px; padding: 10px 14px; font-weight: 600; }
.amount.active { border-color: #ee0a24; background: #fff1f1; color: #ee0a24; }
.usd-hint { color: #1989fa; font-size: 12px; margin: 10px 0; }
.foreign-note { color: #ff976a; font-size: 12px; margin: 8px 0; }
.btn { margin-top: 14px; }
.voucher h3 { margin: 0 0 10px; }
.vrow { display: flex; justify-content: space-between; padding: 6px 0; font-size: 14px; gap: 12px; }
.vrow span { color: #999; }
.vrow b { word-break: break-all; text-align: right; }
.addr { font-size: 12px; }
.barcode { font-family: monospace; letter-spacing: 3px; font-size: 18px; text-align: center; padding: 12px; background: #f2f3f5; border-radius: 8px; margin-bottom: 10px; }
.note { color: #999; font-size: 13px; }
.status-line { text-align: center; color: #666; margin-top: 8px; }
</style>
