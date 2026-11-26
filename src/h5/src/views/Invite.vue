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
      <van-button type="danger" block round to="/invite/withdraw" style="margin-top: 15px">
        {{ $t('Invite.withdraw') }}
      </van-button>
    </div>
    <van-cell-group inset style="margin-top: 15px">
      <van-cell :title="$t('Invite.record')" is-link to="/invite" />
    </van-cell-group>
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
let pollTimer = null

// 当日佣金（frozen+settled 真数据；30s 轮询 M19#6）
const loadSummary = async () => {
  try {
    const r = await api.get('/campaign/invite_summary')
    todayMx.value = (r.data && r.data.today_mx) || 0
  } catch (e) { /* 未登录隐藏 */ }
}

onMounted(() => {
  loadSummary()
  pollTimer = setInterval(loadSummary, 30000)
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
</style>
