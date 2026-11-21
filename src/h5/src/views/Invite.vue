<template>
  <div class="invite-page">
    <van-nav-bar :title="$t('Invite.title')" left-arrow @click-left="$router.back()" />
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
import { useUserStore } from '../stores/user'
import { useI18n } from 'vue-i18n'
import { showToast } from 'vant'

const { t } = useI18n()
const userStore = useUserStore()

const copyCode = () => {
  if (!userStore.userInfo?.invite_code) return showToast(t('Invite.login_required'))
  navigator.clipboard.writeText(userStore.userInfo.invite_code)
  showToast(t('Invite.copy_success'))
}
</script>

<style scoped>
.invite-page { min-height: 100vh; }
.invite-card {
  background: linear-gradient(135deg, #1989fa, #07c160);
  color: #fff;
  padding: 30px 20px;
  text-align: center;
}
.invite-card h2 { font-size: 20px; margin-bottom: 10px; }
.invite-card p { font-size: 13px; opacity: 0.8; margin-bottom: 20px; }
.code-box { display: flex; align-items: center; justify-content: center; gap: 10px; }
.code {
  background: rgba(255,255,255,0.2);
  padding: 8px 16px;
  border-radius: 6px;
  font-size: 18px;
  font-weight: bold;
  letter-spacing: 2px;
}
</style>
