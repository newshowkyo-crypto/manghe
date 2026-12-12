<template>
  <div class="up-index">
    <van-nav-bar :title="$t('nav.upgrade')" left-arrow @click-left="$router.back()" />
    <div class="content">
      <div class="card" v-if="prize">
        <h3>Stake</h3>
        <div class="pk">{{ prize.goods_name }}</div>
        <div class="pv">{{ mxMoney(prize.value_basis) }}</div>
      </div>
      <div class="card">
        <h3>Objetivo</h3>
        <button type="button" :aria-pressed="targetBgId === t.bg_id" v-for="t in targets" :key="t.bg_id" class="target" :class="{ active: targetBgId === t.bg_id }" @click="targetBgId = t.bg_id">
          <span>{{ t.name }}</span>
          <b>{{ mxMoney(t.mx.value_cents) }}</b>
        </button>
      </div>
      <div class="chance" v-if="q">Probabilidad: <b>{{ (q.chance_bps / 100).toFixed(2) }}%</b></div>
      <van-button type="primary" block :disabled="!q" :loading="loading" @click="doRoll">MEJORAR</van-button>
      <div class="res" v-if="result">{{ result.win ? '🎉 ¡MEJORADO!' : '😢 Perdiste el premio' }}</div>
    </div>
  </div>
</template>

<script>
// Upgrade 页（任务卡 K08 / primedrop 屏 06 语义）：成功率公示 + roll + 结果
import api, { userFacingMsg } from '../../utils/api'
import { showToast } from 'vant'

export default {
  name: 'UpgradeIndex',
  data() { return { prize: null, targets: [], targetBgId: null, q: null, loading: false, result: null } },
  async mounted() {
    const pid = Number(this.$route.query.prize_id) || 0
    try {
      const r = await api.post('/upgrade/quote', { user_goods_id: pid, target_goods_id: null })
      this.targets = (r.data.targets || []).filter((t) => t.mx.value_cents > 100) // 粗过滤（quote 再验）
      this.prize = { goods_name: 'Premio #' + pid, value_basis: (r.data.targets && r.data.targets.length) ? 0 : 0 }
      // 取 prize 详情（quote 返回 targets；stake 详情由 first quote 拿）
      if (r.data.quote) { this.q = r.data.quote; this.prize = { goods_name: 'Premio', value_basis: r.data.quote.stake_cents } }
    } catch (e) { /* interceptor */ }
  },
  methods: {
    async refreshQuote() {
      try {
        const r = await api.post('/upgrade/quote', { user_goods_id: Number(this.$route.query.prize_id), target_goods_id: this.targetBgId })
        this.q = r.data.quote
      } catch (e) { /* interceptor */ }
    },
    async doRoll() {
      this.loading = true
      try {
        const r = await api.post('/upgrade/roll', { user_goods_id: Number(this.$route.query.prize_id), target_goods_id: this.targetBgId, client_seed: 'up-' + Math.random().toString(36).slice(2, 10) })
        if (r.code === 200) {
          this.result = r.data
          showToast(r.data.win ? '¡MEJORADO!' : 'Sin suerte esta vez')
        } else showToast(userFacingMsg(r.msg, 'common.operation_fail'))
      } catch (e) { /* interceptor */ }
      this.loading = false
    },
  },
}
</script>

<style scoped>
.content { padding: 14px; display: grid; gap: 12px; }
.card { background: var(--bg-card-solid); border-radius: 12px; padding: 14px; }
.card h3 { margin: 0 0 8px; font-size: 14px; }
.pk { font-weight: 700; }
.pv { color: var(--success); font-weight: 700; }
.target { font: inherit; background: var(--bg-card-solid); color: var(--text-primary); width: 100%; gap: 8px; text-align: start; overflow-wrap: anywhere; display: flex; justify-content: space-between; align-items: center; padding: 10px; border: 1px solid var(--border-color-strong); border-radius: 8px; margin-bottom: 6px; cursor: pointer; min-height: 44px; }
.target.active { border-color: var(--brand-primary-text); background: var(--brand-primary-light); }
.chance { text-align: center; font-size: 15px; font-weight: 700; color: var(--brand-primary-text); }
.res { text-align: center; font-weight: 800; font-size: 16px; }
</style>
