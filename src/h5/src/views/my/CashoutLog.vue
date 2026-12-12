<template>
  <div class="co-log">
    <van-nav-bar :title="$t('col.title')" left-arrow @click-left="$router.back()" />
    <div class="content">
      <van-empty v-if="!items.length && !loading" :description="$t('common.no_data')" />
      <div v-for="it in items" :key="it.cashout_id" class="log-card">
        <div class="l-row">
          <b>{{ fmt(it.amount) }}</b>
          <van-tag :type="tagType(it.status)">{{ statusText(it.status) }}</van-tag>
        </div>
        <div class="l-sub">{{ $t('co.fee') }}: {{ fmt(it.fee) }} · {{ $t('col.clabe_tail') }} {{ it.clabe_tail }}</div>
        <div class="l-sub" v-if="it.spei_ref">{{ providerLabel(it.spei_ref) }}: {{ it.spei_ref }}</div>
        <div class="l-sub time">{{ it.created_at }}</div>
      </div>
    </div>
  </div>
</template>

<script>
// 提现流水（任务卡 K04）
import api from '../../utils/api'
import { fmtMinor } from '../../utils/money' // L01：补 F02 漏导入

export default {
  name: 'CashoutLog',
  data() { return { items: [], loading: false } },
  async mounted() { this.load() },
  methods: {
    // F04：ref 前缀→通道标签（CX=SPEI/NEQ=Nequi/TRF=Transferencia/YAP=Yape；未知=Ref）
    providerLabel(ref) {
      const pre = String(ref || '').slice(0, 3)
      const map = { CX: this.$t('col.provider_spei'), NEQ: this.$t('col.provider_nequi'), TRF: this.$t('col.provider_transferencia'), YAP: this.$t('col.provider_yape') }
      return map[pre] || this.$t('col.provider_ref')
    },
    fmt(cents) { return fmtMinor(cents) },
    tagType(s) { return { review: 'warning', approved: 'primary', paid: 'success', rejected: 'danger' }[s] || 'default' },
    statusText(s) {
      return { review: 'En revisión', approved: 'Aprobado', paid: 'Pagado', rejected: 'Rechazado' }[s] || s
    },
    async load() {
      this.loading = true
      try {
        const r = await api.get('/user/cashout_log', { params: { page: 1, size: 20 } })
        this.items = (r.data && r.data.items) || []
      } catch (e) { /* interceptor */ }
      this.loading = false
    },
  },
}
</script>

<style scoped>
.co-log { min-height: 100vh; background: var(--bg-page); }
.content { padding: 12px; }
.log-card { overflow-wrap: anywhere; line-height: 1.5; background: var(--bg-card-solid); border-radius: 10px; padding: 12px; margin-bottom: 10px; }
.l-row { gap: 8px; flex-wrap: wrap; font-variant-numeric: tabular-nums; display: flex; justify-content: space-between; align-items: center; }
.l-sub { font-size: 12px; color: var(--text-secondary); margin-top: 4px; }
.time { color: var(--text-secondary); }
</style>
