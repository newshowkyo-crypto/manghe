<template>
  <div class="lb-page">
    <van-nav-bar title="Top ganadores de hoy" left-arrow @click-left="$router.back()" />
    <div class="lb-body">
      <van-empty v-if="!top.length" description="Aún no hay ganadores hoy" />
      <div v-for="(w, i) in top" :key="i" class="row">
        <span class="rank">#{{ i + 1 }}</span>
        <span class="who">{{ w.who }}</span>
        <span class="prize">{{ w.prize }}</span>
        <b class="amt">MX${{ (w.amount_mx / 100).toFixed(2) }}</b>
      </div>
    </div>
  </div>
</template>

<script>
// Top ganadores（任务卡 J28 / v2 D#9）：仅真实流水（无数据空态，红线 C12）
import api from '../../utils/api'

export default {
  name: 'Leaderboard',
  data() { return { top: [] } },
  async mounted() {
    try {
      const r = await api.get('/campaign/leaderboard')
      this.top = r.data.top || []
    } catch (e) { /* interceptor */ }
  },
}
</script>

<style scoped>
.lb-body { padding: 12px; }
.row { display: flex; align-items: center; gap: 8px; padding: 10px 8px; border-bottom: 1px solid #f0f0f0; font-size: 14px; }
.rank { width: 32px; font-weight: 800; color: #f59e0b; }
.who { width: 80px; }
.prize { flex: 1; color: #666; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.amt { color: #16a34a; }
</style>
