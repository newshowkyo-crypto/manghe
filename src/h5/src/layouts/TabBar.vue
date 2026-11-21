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
  min-height: 100vh;
  padding-bottom: 50px;
}
</style>
