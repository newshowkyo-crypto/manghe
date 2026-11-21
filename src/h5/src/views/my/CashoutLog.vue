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
        <div class="l-sub" v-if="it.spei_ref">SPEI: {{ it.spei_ref }}</div>
        <div class="l-sub time">{{ it.created_at }}</div>
      </div>
    </div>
  </div>
</template>

<script>
// 提现流水（任务卡 K04）
import api from '../../utils/api'

export default {
  name: 'CashoutLog',
  data() { return { items: [], loading: false } },
  async mounted() { this.load() },
  methods: {
    fmt(cents) { return 'MX$' + (Number(cents || 0) / 100).toFixed(2) },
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
.content { padding: 12px; }
.log-card { background: #fff; border-radius: 10px; padding: 12px; margin-bottom: 10px; }
.l-row { display: flex; justify-content: space-between; align-items: center; }
.l-sub { font-size: 12px; color: #999; margin-top: 4px; }
.time { opacity: .7; }
</style>
