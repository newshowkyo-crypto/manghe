<template>
  <div class="invite-page">
    <van-nav-bar :title="$t('Invite.title')" left-arrow @click-left="$router.back()" />
    <!-- 实时收益条（任务卡 K05 / M19#6）：当日佣金真数据 30s 轮询 -->
    <div class="live-earn">
      💰 {{ $t('invite.earned_today') }}: <b>{{ mxMoney(todayMx) }}</b>
    </div>
    <div class="invite-card">
      <h2>{{ $t('Invite.subtitle') }}</h2>
      <p>{{ $t('Invite.desc') }}</p>
      <div class="code-box">
        <div class="code">{{ userStore.userInfo?.invite_code || $t('Invite.login_required') }}</div>
        <van-button size="small" type="primary" @click="copyCode">{{ $t('Invite.copy') }}</van-button>
      </div>
      <!-- LOOP-K N01（G-23）：佣金只进开盒余额、不可提现——明示并展示明细，去掉提现按钮 -->
      <div class="commission-note">{{ $t('Invite.commission_note') }}</div>
    </div>
    <div class="commission-section">
      <div class="section-title">{{ $t('Invite.commission_detail') }}</div>
      <van-empty v-if="!commList.length" :description="$t('Invite.commission_empty')" />
      <div v-else class="commission-list">
        <div class="commission-item" v-for="item in commList" :key="item.id">
          <div class="commission-left">
            <div class="commission-amount">+{{ mxMoney(item.commission) }}</div>
            <div class="commission-meta">{{ commissionRate(item.rate_bps) }} · {{ statusLabel(item.status) }}</div>
          </div>
          <div class="commission-time">{{ shortDate(item.created_at) }}</div>
        </div>
        <div class="commission-more" v-if="commList.length < commTotal">
          <van-button size="small" plain round @click="loadMore">{{ $t('Invite.commission_more') }}</van-button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { useUserStore } from '../stores/user'
import { useI18n } from 'vue-i18n'
import { showToast } from 'vant'
import api from '../utils/api'

const { t } = useI18n()
const userStore = useUserStore()
const todayMx = ref(0)
const commList = ref([])
const commTotal = ref(0)
let pollTimer = null

// 当日佣金（frozen+settled 真数据；30s 轮询 M19#6）
const loadSummary = async () => {
  try {
    const r = await api.get('/campaign/invite_summary')
    todayMx.value = (r.data && r.data.today_mx) || 0
  } catch (e) { /* 未登录隐藏 */ }
}

// 佣金明细（LOOP-K N01：GET /api/member/commission_log，只读）
const loadCommissions = async () => {
  try {
    const r = await api.get('/member/commission_log', { params: { page: 1, limit: 20 } })
    const d = (r && r.data) || {}
    commTotal.value = d.total || 0
    commList.value = d.list || []
  } catch (e) { /* 空列表 */ }
}

const loadMore = async () => {
  try {
    const next = Math.floor(commList.value.length / 20) + 1
    const r = await api.get('/member/commission_log', { params: { page: next, limit: 20 } })
    const d = (r && r.data) || {}
    commTotal.value = d.total || commTotal.value
    commList.value = commList.value.concat(d.list || [])
  } catch (e) { /* 空列表 */ }
}

const commissionRate = (bps) => `${(Number(bps || 0) / 100).toFixed(2)}%`
const statusLabel = (status) => {
  const map = { frozen: t('Invite.status_frozen'), settled: t('Invite.status_settled'), cancelled: t('Invite.status_cancelled') }
  return map[status] || status
}
const shortDate = (s) => String(s || '').slice(0, 10)

onMounted(async () => {
  loadSummary()
  loadCommissions()
  pollTimer = setInterval(loadSummary, 30000)
  // 邀请码取自内存里的会员资料，而资料此前只在「我的」页拉取：登录后直接打开 /invite（刷新、深链）时
  // 资料还是空的，页面会把「请先登录」当成邀请码显示出来。进入页面时补拉一次
  if (userStore.token && !userStore.userInfo?.invite_code) {
    try { await userStore.fetchProfile() } catch (e) { /* 拉取失败：保持原样，由接口拦截器提示 */ }
  }
})
onBeforeUnmount(() => clearInterval(pollTimer))

const copyCode = () => {
  if (!userStore.userInfo?.invite_code) return showToast(t('Invite.login_required'))
  navigator.clipboard.writeText(userStore.userInfo.invite_code)
  showToast(t('Invite.copy_success'))
}
</script>

<style scoped>
.invite-page { min-height: 100vh; background: var(--bg-page); }
.live-earn {
  background: #fff3c4;
  color: #7a5b00;
  font-weight: 700;
  font-size: 14px;
  padding: 10px 16px;
  text-align: center;
}
.invite-card {
  background: linear-gradient(135deg, var(--c-solid-primary), var(--c-solid-success));
  color: #fff;
  padding: 30px 20px;
  text-align: center;
}
.invite-card h2 { font-size: 20px; margin-bottom: 10px; }
.invite-card p { font-size: 13px; margin-bottom: 20px; }
.code-box { display: flex; align-items: center; justify-content: center; gap: 10px; }
.code {
  background: rgba(255,255,255,0.08);
  padding: 8px 16px;
  border-radius: 6px;
  font-size: 18px;
  font-weight: bold;
  letter-spacing: 2px;
}
.commission-note {
  margin-top: 16px;
  font-size: 12px;
  line-height: 1.5;
  opacity: 0.95;
}
.commission-section { padding: 12px; }
.section-title { font-size: 15px; font-weight: 700; color: var(--text-primary); padding: 4px 2px 8px; }
.commission-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: var(--bg-card-solid);
  border-radius: 10px;
  padding: 12px 14px;
  margin-bottom: 8px;
}
.commission-amount { font-size: 16px; font-weight: 700; color: var(--text-primary); }
.commission-meta { font-size: 12px; color: var(--text-secondary); margin-top: 2px; }
.commission-time { font-size: 12px; color: var(--text-placeholder); }
.commission-more { text-align: center; padding: 4px 0 12px; }
</style>
