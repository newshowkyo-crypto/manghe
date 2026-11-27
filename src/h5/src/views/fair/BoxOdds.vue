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
      </div>

      <div class="section">
        <h3>{{ $t('fair.item_name') }} / {{ $t('fair.odds') }}</h3>
        <div class="odds-list">
          <div v-for="it in data.items" :key="it.goods_id" class="odds-item">
            <div class="odds-info">
              <span class="name">{{ it.goods_name }}</span>
              <van-tag :type="levelColor(it.fulfill_type)">{{ fulfillLabel(it.fulfill_type) }}</van-tag>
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
.content { padding: 12px; }
.hero { background: var(--bg-card-solid); border-radius: 10px; padding: 14px; }
.hero h2 { margin: 0 0 4px; font-size: 20px; color: var(--text-primary); }
.subtitle { color: var(--danger); font-weight: 600; margin: 0 0 8px; }
.price-row { display: flex; gap: 16px; font-size: 14px; color: var(--text-primary); }
.section { background: var(--bg-card-solid); border-radius: 10px; padding: 14px; margin-top: 12px; }
.section h3 { margin: 0 0 10px; font-size: 15px; color: var(--text-primary); }
.odds-item { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid var(--divider); }
.odds-item:last-child { border-bottom: none; }
.odds-info { display: flex; gap: 8px; align-items: center; }
.odds-info .name { color: var(--text-primary); }
.odds-nums { display: flex; gap: 12px; font-size: 13px; color: var(--text-secondary); }
.pct { color: var(--danger); font-weight: 600; }
.guarantee p { font-size: 13px; color: var(--text-secondary); margin: 0; }
.hash { word-break: break-all; font-size: 12px; color: var(--text-primary); background: var(--bg-subtle); padding: 8px; border-radius: 6px; display: block; }
.note { font-size: 12px; color: var(--text-secondary); }
.loading { text-align: center; padding: 40px; }
.actions { margin-top: 16px; padding-bottom: 24px; }
.error-box { padding: 40px 16px; text-align: center; }
.run-bar { border: 1px dashed #ee0a24; border-radius: 8px; padding: 10px; margin-top: 10px; }
.run-bar b { display: block; margin-bottom: 6px; color: var(--danger); }
.last-one { font-weight: 800; color: var(--warning); margin-top: 6px; }
.last-one.lo { color: var(--danger); font-size: 16px; animation: pulse 1s infinite; }
@keyframes pulse { 50% { opacity: .5; } }
</style>
