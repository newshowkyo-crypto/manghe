<template>
  <div class="lb-page">
    <van-nav-bar :title="$t('nav.leaderboard')" left-arrow @click-left="$router.back()" />
    <div class="lb-body">
      <van-empty v-if="!loggedIn" :description="$t('common.login_to_view')"><van-button @click="$router.push('/login')">{{ $t('login.title') }}</van-button></van-empty>
      <van-empty v-else-if="!top.length" description="Aún no hay ganadores hoy" />
      <div v-for="(w, i) in top" :key="i" class="row">
        <span class="rank">#{{ i + 1 }}</span>
        <span class="who">{{ w.who }}</span>
        <span class="prize">{{ w.prize }}</span>
        <b class="amt">{{ mxMoney(w.amount_mx) }}</b>
      </div>
    </div>
  </div>
</template>

<script>
// Top ganadores（任务卡 J28 / v2 D#9）：仅真实流水（无数据空态，红线 C12）
import api from '../../utils/api'

export default {
  name: 'Leaderboard',
  data() { return { top: [], loggedIn: !!localStorage.getItem('token') } },
  async mounted() {
    // 接口需登录：游客不发请求（原为发请求拿 401 后落到「今天还没有赢家」的空态，与事实不符），改为登录引导
    if (!this.loggedIn) return
    try {
      const r = await api.get('/campaign/leaderboard')
      this.top = r.data.top || []
    } catch (e) { /* interceptor */ }
  },
}
</script>

<style scoped>
.lb-page { min-height: 100vh; background: var(--bg-page); }
.lb-body { padding: 6px; margin: 12px; background: var(--bg-card-solid); border-radius: 14px; }
.row { display: flex; align-items: center; gap: 8px; padding: 10px 8px; border-bottom: 1px solid var(--divider); font-size: 14px; }
.rank { width: 32px; font-weight: 800; color: var(--brand-primary-text); }
.who { flex: 1; overflow-wrap: anywhere; }
.prize { flex: 1; color: var(--text-secondary); overflow-wrap: anywhere; }
.amt { font-variant-numeric: tabular-nums; font-weight: 600; color: var(--success); }
</style>
