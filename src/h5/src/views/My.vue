<template>
  <div class="my-page">
    <van-nav-bar :title="$t('nav.my')" />

    <div class="user-card" v-if="userStore.userInfo">
      <van-image round width="60" height="60" :src="userStore.userInfo.avatar || defaultAvatar" alt="" />
      <div class="user-info">
        <div class="nickname">{{ userStore.userInfo.nickname || userStore.userInfo.mobile }}</div>
        <!-- 没有邀请码的账号（早期数据）不显示空标签 -->
        <div v-if="userStore.userInfo.invite_code" class="invite-code">{{ $t('My.invite_code_label') }} {{ userStore.userInfo.invite_code }}</div>
      </div>
    </div>

    <button type="button" class="user-card pressable is-guest" v-else @click="$router.push('/login')">
      <van-icon name="user-o" class="guest-icon" aria-hidden="true" />
      <span class="nickname">{{ $t('My.click_to_login') }}</span>
      <van-icon name="arrow" aria-hidden="true" />
    </button>

    <van-cell-group inset style="margin-top: 15px">
      <van-cell :title="$t('My.balance')" is-link to="/balance" icon="gold-coin-o" />
      <van-cell :title="$t('My.my_orders')" is-link to="/order" icon="orders-o" />
      <van-cell :title="$t('My.shipping_address')" is-link to="/address" icon="location-o" />
      <van-cell :title="$t('My.daily_signin')" is-link to="/campaign/signin" icon="calendar-o" />
      <van-cell :title="$t('My.invite_friends')" is-link to="/invite" icon="friends-o" />
      <van-cell :title="$t('accountSecurity.title')" is-link to="/features/accountSecurity" icon="setting-o" />
      <van-cell :title="$t('My.legal_docs')" is-link to="/info/protocols" icon="description-o" />
      <!-- U20（LOOP-U）：前台语言选择（手动切换 + 刷新恢复 + RTL 同步） -->
      <LanguagePicker />
    </van-cell-group>

    <van-cell-group inset style="margin-top: 15px" v-if="userStore.isLoggedIn">
      <van-cell :title="$t('My.logout')" is-link @click="handleLogout" icon="cross-o" />
    </van-cell-group>
  </div>
</template>

<script setup>
import { onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useUserStore } from '../stores/user'
import LanguagePicker from '../components/common/LanguagePicker.vue'

const router = useRouter()
const userStore = useUserStore()
const defaultAvatar = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="60" height="60"%3E%3Ccircle cx="30" cy="30" r="30" fill="rgba(255,255,255,0.92)"/%3E%3Ctext x="30" y="36" text-anchor="middle" font-family="sans-serif" font-size="16" font-weight="800" fill="%23B45309"%3EU%3C/text%3E%3C/svg%3E'

const handleLogout = () => {
  userStore.logout()
  router.push('/')
}

onMounted(async () => {
  if (userStore.isLoggedIn) {
    try { await userStore.fetchProfile() } catch (e) {}
  }
})
</script>

<style scoped>
.my-page { min-height: 100vh; padding-bottom: calc(50px + env(safe-area-inset-bottom)); background: var(--bg-subtle); }
.user-card {
  display: flex;
  align-items: center;
  margin: 16px;
  width: calc(100% - 32px);
  border-radius: 14px;
  border: none;
  padding: 18px 16px;
  text-align: start;
  background: var(--brand-primary);
  color: var(--c-on-light);
}
/* 游客态整块可点跳登录 */
.user-card.is-guest { cursor: pointer; gap: 12px; }
.guest-icon { background: white; color: var(--c-on-light); border-radius: 50%; padding: 12px; font-size: 24px; }
.is-guest .nickname { flex: 1; white-space: normal; }
.my-page :deep(.van-cell__left-icon) { font-size: 20px; margin-inline-end: 12px; color: var(--text-secondary); }
.user-info { margin-inline-start: 15px; min-width: 0; }
.nickname { font-size: 18px; font-weight: bold; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.invite-code { font-size: 12px; margin-top: 4px; }

/* 列表行高 48（触达面积）；行内容与路由不变 */
.my-page :deep(.van-cell) { min-height: 52px; align-items: center; }
</style>
