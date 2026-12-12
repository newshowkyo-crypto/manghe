<template>
  <div class="tabbar-layout">
    <router-view />
    <van-tabbar v-model="active" route>
      <van-tabbar-item icon="home-o" to="/">{{ $t('nav.home') }}</van-tabbar-item>
      <van-tabbar-item icon="shop-o" to="/shop">{{ $t('nav.shop') }}</van-tabbar-item>
      <van-tabbar-item icon="gift-o" to="/welfare">{{ $t('nav.welfare') }}</van-tabbar-item>
      <van-tabbar-item icon="bag-o" to="/warehouse">{{ $t('nav.warehouse') }}</van-tabbar-item>
      <van-tabbar-item icon="user-o" to="/my">{{ $t('nav.my') }}</van-tabbar-item>
    </van-tabbar>
  </div>
</template>

<script setup>
import { ref } from 'vue'
const active = ref(0)
</script>

<style scoped>
.tabbar-layout {
  --van-tabbar-height: 60px;
  min-height: 100vh;
  background: var(--bg-subtle);
  /* 标签栏高度 + 底部安全区（Vant 标签栏在全面屏上自己会垫出 safe-area，页面内容跟着让位） */
  padding-bottom: calc(var(--van-tabbar-height) + env(safe-area-inset-bottom));
}
.tabbar-layout :deep(.van-tabbar-item--active) { font-weight: 700; }
.tabbar-layout :deep(.van-tabbar-item--active .van-tabbar-item__icon) {
  background: var(--brand-primary-light);
  padding: 2px 12px;
  margin-top: -4px;
  border-radius: 16px;
}
.tabbar-layout :deep(.van-tabbar-item__text) { font-size: clamp(11px, 3.15vw, 13px); text-align: center; }
.tabbar-layout :deep(.van-empty__bottom .van-button) { min-width: 160px; }
.tabbar-layout :deep(.van-empty__image:has(.guest-symbol)) {
  display: grid;
  place-items: center;
  width: 84px;
  height: 84px;
  border-radius: 50%;
  color: var(--brand-primary-text);
  background: var(--brand-primary-light);
  font-size: 40px;
}
</style>
