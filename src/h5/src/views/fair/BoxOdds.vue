<template>
  <div class="fair-odds">
    <van-nav-bar :title="$t('fair.title')" left-arrow @click-left="$router.back()" />
    <div v-if="error" class="error-box">
      <van-empty :description="error" />
      <van-button size="small" plain @click="$router.push('/')">{{ $t('fair.back_home') }}</van-button>
    </div>
    <div v-else-if="data" class="content">
      <div class="hero">
        <h2>{{ data.name }}</h2>
        <p class="subtitle">{{ $t('fair.subtitle') }}</p>
        <div class="price-row">
          <span>{{ $t('fair.box_price') }}: <b>{{ fmt(data.price_mx) }}</b></span>
          <span>{{ $t('fair.ev') }}: <b>{{ fmt(data.ev_mx) }}</b></span>
        </div>
        <p class="ev-note">{{ $t('fair.ev_note') }}</p>
      </div>

      <div class="section">
        <h3 class="columns">{{ $t('fair.item_name') }} <span>{{ $t('fair.odds') }}</span></h3>
        <div class="odds-list">
          <div v-for="it in data.items" :key="it.goods_id" class="odds-item">
            <div class="odds-info">
              <span class="name">{{ it.goods_name }}</span>
              <van-tag plain :type="levelColor(it.fulfill_type)">{{ fulfillLabel(it.fulfill_type) }}</van-tag>
            </div>
            <div class="odds-nums">
              <!-- N47（G-14）：估值为 null（奖品无合法来源）时不显示金额 -->
              <span v-if="it.msrp_mx != null">{{ $t('fair.msrp') }}: {{ fmt(it.msrp_mx) }}</span>
              <span class="pct">{{ pct(it.odds_bps) }}</span>
            </div>
          </div>
        </div>
      </div>

      <div v-if="data.guarantee && data.guarantee.enabled" class="section guarantee">
        <h3>{{ $t('fair.guarantee') }}</h3>
        <p>{{ $t('fair.guarantee_desc') }} ({{ data.guarantee.max_draws }})</p>
      </div>

      <div class="section seed">
        <h3>{{ $t('fair.seed_hash') }}</h3>
        <div class="run-bar" v-if="run">
          <b>Quedan: {{ run.run_left }}/{{ run.run_total }}</b>
          <van-progress :percentage="(run.run_left / run.run_total) * 100" color="var(--c-solid-danger)" />
          <div class="last-one lo" v-if="run.run_left === 1">¡ÚLTIMO! + Premio Last One</div>
          <div class="last-one" v-else-if="run.sold_out">SOLD OUT</div>
        </div>
        <code class="hash">{{ data.server_seed_hash }}</code>
        <p class="note">{{ $t('fair.seed_hash_note') }}</p>
        <van-button size="small" plain type="primary" to="/fair/verify">
          {{ $t('fair.verify_title') }}
        </van-button>
      </div>

      <div class="actions">
        <van-button type="primary" block :to="`/box/${$route.params.id}`">{{ $t('fair.open_box') }}</van-button>
      </div>
    </div>
    <van-loading v-else class="loading" />
  </div>
</template>

<script>
import api, { userFacingMsg } from '../../utils/api'
import { fmtMinor } from '../../utils/money' // L01：补 F02 漏导入
import { fulfillLabel } from '../../utils/labels' // C5：履约类型内部值 → 本地化标签

export default {
  name: 'FairBoxOdds',
  data() {
    return { data: null, error: '', run: null }
  },
  async mounted() {
    try {
      const r = await api.get(`/fair/box/${this.$route.params.id}`)
      if (r.code === 200) this.data = r.data
      else this.error = userFacingMsg(r.msg, 'fair.error_not_found')
      try {
        const rr = await api.get('/fair/run/' + this.$route.params.id)
        if (rr.data && rr.data.run_total) this.run = rr.data
      } catch (e) { /* 普通盒 */ }
    } catch (e) {
      this.error = this.$t('fair.error_not_found')
    }
  },
  methods: {
    fmt(cents) {
      return fmtMinor(cents)
    },
    pct(bps) {
      return (Number(bps || 0) / 100).toFixed(2) + '%'
    },
    levelColor(t) {
      return t === 'digital' ? 'success' : t === 'stock' ? 'danger' : 'warning'
    },
    // Options API 须包进 methods 才能在模板里调用（简写属性写法 h5-ref-check 不识别）
    fulfillLabel(type) { return fulfillLabel(type) },
  },
}
</script>

<style scoped>
.fair-odds { min-height: 100vh; background: var(--bg-subtle); }
.content { padding: 16px; overflow-wrap: anywhere; }
.hero h2 { margin: 0 0 6px; font-size: 23px; letter-spacing: -.03em; }
.subtitle, .note, .guarantee p { color: var(--text-secondary); font-size: 14px; line-height: 1.5; }
.price-row { display: grid; grid-template-columns: 1fr 1fr; padding: 14px; margin-top: 14px; font-size: 13px; color: var(--text-secondary); background: var(--bg-card-solid); border-radius: 12px; }
.price-row span { display: flex; flex-direction: column; justify-content: space-between; }
.price-row span + span { border-inline-start: 1px solid var(--border-color-strong); padding-inline-start: 12px; }
.ev-note { margin: 8px 4px; font-size: 13px; color: var(--text-secondary); line-height: 1.45; }
.price-row b { display: block; color: var(--text-primary); margin-top: 4px; font-size: 18px; }
.price-row span:first-child b { color: var(--brand-primary-text); }
.section { background: var(--bg-card-solid); border-radius: 14px; padding: 16px; margin-top: 16px; }
.section h3 { margin: 0 0 8px; font-size: 16px; }
.columns, .odds-item { display: flex; justify-content: space-between; gap: 12px; }
.odds-item { align-items: center; padding: 10px 0; border-top: 1px solid var(--divider); }
.odds-item:last-child { padding-bottom: 0; }
.odds-info { display: flex; align-items: start; flex-direction: column; gap: 4px; font-size: 14px; font-weight: 500; }
.odds-nums { flex: none; max-width: 44%; text-align: end; font-size: 13px; color: var(--text-secondary); }
.pct { display: block; color: var(--text-primary); font-size: 15px; font-weight: 700; font-variant-numeric: tabular-nums; }
.hash { word-break: break-all; font-size: 13px; line-height: 1.5; background: var(--bg-subtle); padding: 10px; border-radius: 8px; display: block; }
.note { margin: 12px 0; }
.loading, .error-box { text-align: center; padding: 40px 16px; }
.actions { margin-top: 16px; padding-bottom: calc(24px + env(safe-area-inset-bottom)); }
.run-bar { border: 1px dashed #ee0a24; border-radius: 8px; padding: 10px; margin-top: 10px; }
.run-bar b { display: block; margin-bottom: 6px; color: var(--danger); }
.last-one { font-weight: 800; color: var(--warning); margin-top: 6px; }
.last-one.lo { color: var(--danger); font-size: 16px; animation: pulse 1s infinite; }
@keyframes pulse { 50% { opacity: .5; } }
</style>
