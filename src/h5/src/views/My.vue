<template>
  <div class="my-page">
    <van-nav-bar :title="$t('nav.my')" />

    <div class="user-card" v-if="userStore.userInfo">
      <van-image round width="60" height="60" :src="userStore.userInfo.avatar || defaultAvatar" />
      <div class="user-info">
        <div class="nickname">{{ userStore.userInfo.nickname || userStore.userInfo.mobile }}</div>
        <div class="invite-code">{{ $t('My.invite_code_label') }} {{ userStore.userInfo.invite_code }}</div>
      </div>
    </div>

    <div class="user-card" v-else @click="$router.push('/login')">
      <van-image round width="60" height="60" :src="defaultAvatar" />
      <div class="user-info">
        <div class="nickname">{{ $t('My.click_to_login') }}</div>
      </div>
    </div>

    <van-cell-group inset style="margin-top: 15px">
      <van-cell :title="$t('My.balance')" is-link to="/balance" icon="gold-coin-o" />
      <van-cell :title="$t('My.points')" :value="userStore.userInfo?.integral || 0" icon="points" />
      <van-cell :title="$t('My.my_orders')" is-link to="/order" icon="orders-o" />
      <van-cell :title="$t('My.shipping_address')" is-link to="/address" icon="location-o" />
      <van-cell :title="$t('My.coupon')" is-link to="/coupon" icon="coupon-o" />
      <van-cell :title="$t('My.daily_signin')" is-link to="/campaign/signin" icon="calendar-o" />
      <van-cell :title="$t('My.vip_level')" is-link to="/vip" icon="diamond-o" />
      <van-cell :title="$t('My.invite_friends')" is-link to="/invite" icon="friends-o" />
      <van-cell :title="$t('accountSecurity.title')" is-link to="/features/accountSecurity" icon="setting-o" />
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

const router = useRouter()
const userStore = useUserStore()
const defaultAvatar = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="60" height="60"%3E%3Crect fill="%23eee" width="60" height="60"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="10" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EU%3C/text%3E%3C/svg%3E'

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
.my-page { min-height: 100vh; padding-bottom: 50px; background: var(--bg-page); }
.user-card {
  display: flex;
  align-items: center;
  padding: 20px;
  background: var(--c-solid-danger);
  color: #fff;
}
.user-info { margin-left: 15px; }
.nickname { font-size: 18px; font-weight: bold; }
.invite-code { font-size: 12px; margin-top: 4px; }
</style>
