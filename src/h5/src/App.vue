<template>
  <router-view />
  <PwaUpdatePrompt />
  <PwaInstallPrompt />
  <WelcomeStack />
  <OnboardingHost />
  <FlashAlert />
</template>

<script setup>
// F02：启动刷新活动币种（登录→wallet.currency；匿名→region-policy 国别映射）
import { onMounted } from 'vue'
import { refreshCurrency } from './utils/currency-store'
onMounted(() => { refreshCurrency().catch(() => {}) })
</script>

<style>
* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}
body {
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  background: #f5f5f5;
  color: #333;
}
#app {
  max-width: 500px;
  margin: 0 auto;
  min-height: 100vh;
}
</style>
