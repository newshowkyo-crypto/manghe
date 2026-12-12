<template>
  <div class="top-winners" v-if="top.length">
    <button type="button" class="tw-title" @click="$router.push('/campaign/leaderboard')"><van-icon name="award-o" /> {{ $t('home.mx_top_winners') }} ›</button>
    <div v-for="(w, i) in top" :key="i" class="tw-row">
      <span class="rank">#{{ i + 1 }}</span>
      <span class="who">{{ w.who }}</span>
      <span class="prize">{{ w.prize }}</span>
      <b class="amt">{{ mxMoney(w.amount_mx) }}</b>
    </div>
  </div>
</template>

<script>
// Top ganadores（任务卡 K01 / M19#9）：真实流水（leaderboard 端点），无数据整块隐藏（红线 C12）
import api from '../../utils/api'

export default {
  name: 'TopWinners',
  data() { return { top: [] } },
  async mounted() {
    // 接口需登录：游客不发请求（原为发请求拿 401 后隐藏），整块保持隐藏
    if (!localStorage.getItem('token')) return
    try {
      const r = await api.get('/campaign/leaderboard')
      this.top = (r.data && r.data.top) || []
    } catch (e) { /* 未登录隐藏 */ }
  },
}
</script>

<style scoped>
.top-winners { background: var(--bg-card-solid); border-radius: 12px; margin: 0 12px 12px; padding: 12px 14px; }
.tw-title { background: none; border: 0; gap: 4px; font-weight: 800; font-size: 14px; color: var(--brand-primary-text); cursor: pointer; margin-bottom: 8px; min-height: 44px; display: flex; align-items: center; }
.tw-title .van-icon { font-size: 16px; }
.tw-row { display: flex; align-items: center; gap: 8px; font-size: 12px; padding: 6px 0; border-bottom: 1px solid var(--divider); }
.tw-row:last-child { border-bottom: none; }
.rank { color: var(--brand-primary-text); font-weight: 800; width: 26px; }
.who { width: 70px; color: var(--text-secondary); }
.prize { flex: 1; color: var(--text-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.amt { color: var(--success); }
</style>
