<template>
  <div class="pay-mx">
    <van-nav-bar :title="$t('paymx.title')" left-arrow @click-left="$router.back()" />

    <!-- 通道选择 -->
    <div class="section" v-if="!voucher">
      <div class="section-title">{{ $t('paymx.pick_channel') }}</div>
      <!-- E03：非 MX 用户提示（通道只剩 card/usdt 时展示） -->
      <div class="foreign-note" v-if="channels.length && !channels.find((c) => c.channel === 'spei')">{{ $t('paymx.foreign_note') }}</div>
      <div v-if="!channels.length" class="channel-note" role="status">
        {{ $t(channelsLoading ? 'common.loading' : 'paymx.no_channels') }}
      </div>
      <div class="chips">
        <button type="button" :aria-pressed="c.channel === channel" v-for="c in channels" :key="c.channel" class="chip" :class="{ active: c.channel === channel }" @click="switchChannel(c.channel)">
          <span class="chip-name">{{ channelLabel(c.channel) }}</span>
          <span class="chip-limit">{{ limitText(c) }}</span>
        </button>
      </div>

      <div class="section-title">{{ $t('paymx.amount') }}</div>
      <div class="amounts">
        <button type="button" :aria-pressed="amountFen === a" v-for="a in amounts" :key="a" class="amount" :class="{ active: amountFen === a }" @click="amountFen = a">
          {{ fmt(a) }}
        </button>
      </div>
      <div class="usd-hint" v-if="usdRate">{{ $t('paymx.usd_hint') }} ≈ USD {{ usdOf(amountFen) }}</div>

      <van-button type="primary" block class="btn" :loading="loading" @click="createQuote">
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

    <!-- dLocal 凭证（F01：CO/CL/PE 托管页跳转） -->
    <div class="section voucher" v-if="voucher && voucher.provider === 'dlocal'">
      <h3>{{ dlocalMethodLabel }}</h3>
      <div class="vrow"><span>{{ $t('paymx.reference') }}</span><b>{{ voucher.reference }}</b></div>
      <div class="vrow"><span>{{ $t('paymx.amount') }}</span><b>{{ fmtMinor(voucher.currency, voucher.amount_minor) }}</b></div>
      <countdown :until="dlocalUntil" />
      <van-button type="primary" block class="btn" @click="goPay">{{ $t('paymx.pay_now') }}</van-button>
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
import { formatMinor, CURRENCIES } from '../../utils/money' // F01/F02：币种感知金额

export default {
  name: 'PayMx',
  components: { Countdown },
  data() {
    return {
      channels: [], channelsLoading: true, usdRate: null,
      channel: 'spei', amounts: [10000, 20000, 30000, 50000, 100000], // MXN 既有静态档（MX 零回归）
      amountFen: 20000,
      dlocalUntil: 0,
      voucher: null, payId: null, statusText: '', polling: false, loading: false,
    }
  },
  async mounted() {
    try {
      const r = await api.get('/pay/mx/channels')
      this.channels = (r.data.channels || []).filter((c) => c.channel !== undefined)
      this.usdRate = r.data.usd_rate
      if (this.channels.length && !this.channels.find((c) => c.channel === this.channel)) this.channel = this.channels[0].channel
      this.regenAmounts() // F01：非 MXN 档位按通道 min 生成
    } catch (e) { /* interceptor */ }
    finally { this.channelsLoading = false }
  },
  computed: {
    currentChannelDef() { return (this.channels || []).find((c) => c.channel === this.channel) || null },
    dlocalMethodLabel() {
      const map = { pse: 'PSE', nequi: 'Nequi', webpay: 'Webpay', servipag: 'Servipag', yape: 'Yape', plin: 'PLIN', card: 'Tarjeta', usdt: 'USDT TRC20' }
      return map[this.voucher && this.voucher.channel] || this.$t('paymx.title')
    },
    currentCurrency() {
      const def = this.currentChannelDef
      return (def && def.currency) || (this.voucher && this.voucher.currency) || 'MXN'
    },
  },
  methods: {
    // F02：币种感知金额（接口 currency 优先 → MXN 兜底；MXN 输出与旧 fmt 逐字节一致）
    fmt(fen) { return formatMinor(this.currentCurrency, fen) },
    fmtMinor(cur, minor) { return formatMinor(cur || 'MXN', minor) },
    usdOf(minor) {
      const cur = this.currentCurrency
      const def = CURRENCIES[cur] || CURRENCIES.MXN
      const major = def.minor === 0 ? minor : minor / 100
      return (major / this.usdRate).toFixed(2)
    },
    regenAmounts() {
      // F01：非 MXN 按通道 min×[1,2,3,5,10] 生成档位（max 裁剪）；MXN 静态档零回归
      const def = this.currentChannelDef
      if (!def || !def.currency || def.currency === 'MXN') { this.amounts = [10000, 20000, 30000, 50000, 100000]; return }
      const mult = [1, 2, 3, 5, 10]
      let list = mult.map((m) => def.min * m)
      if (def.max) list = list.filter((v) => v <= def.max)
      if (!list.length) list = [def.min]
      this.amounts = list
      if (!this.amounts.includes(this.amountFen)) this.amountFen = this.amounts[0]
    },
    goPay() { if (this.voucher && this.voucher.redirect_url) window.location.href = this.voucher.redirect_url },
    channelLabel(c) {
      const map = { spei: 'SPEI', oxxo: 'OXXO efectivo', card: 'Tarjeta', usdt: 'USDT TRC20', pse: 'PSE', nequi: 'Nequi', webpay: 'Webpay', servipag: 'Servipag', yape: 'Yape', plin: 'PLIN' }
      return map[c] || c
    },
    // 无上限时返回空串（不输出占位符）
    limitText(c) { return c.max_mx ? `≤ ${this.fmt(c.max_mx)}` : '' },
    switchChannel(ch) {
      this.channel = ch
      this.regenAmounts()
    },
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
.pay-mx { min-height: 100vh; background: var(--bg-subtle); }
/* 页面底 / 卡片底随主题（亮色取值与原先写死的近白灰 / 纯白肉眼不可辨）：卡内文字改用随主题取值的文字令牌后，暗色主题下才压得住 */
.section { background: var(--bg-card-solid); border-radius: 16px; margin: 12px; padding: 16px; }
.section-title { font-size: 16px; font-weight: 700; margin-bottom: 10px; color: var(--text-primary); }
.chips, .amounts { display: grid; grid-template-columns: repeat(auto-fit, minmax(112px, 1fr)); gap: 8px; }
.chips { margin-bottom: 20px; }
.channel-note { font-size: 14px; color: var(--text-secondary); line-height: 1.5; }
.chip, .amount { cursor: pointer; background: var(--bg-card-solid); font: inherit; font-size: 14px; overflow-wrap: anywhere; }
.chip.active, .amount.active { box-shadow: inset 0 0 0 1px var(--brand-primary-text); }
.chip { border: 1px solid var(--border-color-strong); border-radius: 8px; padding: 8px 12px; display: flex; flex-direction: column; min-width: 108px; min-height: 44px; justify-content: center; }
.chip.active { border-color: var(--brand-primary-text); background: var(--brand-primary-light); }
/* 通道名、未选中金额、凭证标题 / 值 / 条码原先靠继承 body 的文字色，小节标题靠全局同名类：一律显式写成令牌，暗色主题下不依赖继承 */
.chip-name { font-weight: 600; font-size: 14px; color: var(--text-primary); }
.chip-limit { font-size: 12px; color: var(--text-secondary); }
.amount { border: 1px solid var(--border-color-strong); border-radius: 8px; padding: 10px 4px; font-weight: 600; font-variant-numeric: tabular-nums; color: var(--text-primary); min-height: 44px; display: flex; align-items: center; justify-content: center; }
.amount.active { border-color: var(--brand-primary-text); background: var(--brand-primary-light); color: var(--brand-primary-text); }
.usd-hint { color: var(--info); font-size: 12px; margin: 10px 0; }
.foreign-note { color: var(--brand-primary-text); font-size: 12px; margin: 8px 0; }
.btn { margin-top: 14px; }
.voucher h3 { margin: 0 0 10px; color: var(--text-primary); }
.vrow { display: flex; justify-content: space-between; padding: 6px 0; font-size: 14px; gap: 12px; }
.vrow span { color: var(--text-secondary); }
.vrow b { overflow-wrap: anywhere; text-align: end; color: var(--text-primary); }
.addr { font-size: 12px; }
.barcode { overflow-wrap: anywhere; font-family: monospace; letter-spacing: 3px; font-size: 18px; text-align: center; padding: 12px; background: var(--bg-muted); border-radius: 8px; margin-bottom: 10px; color: var(--text-primary); }
.note { color: var(--text-secondary); font-size: 13px; }
.status-line { text-align: center; color: var(--text-secondary); margin-top: 8px; }
</style>
