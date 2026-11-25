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
// J25/J26/C08 三个全局宿主此前只在模板里写了标签、脚本未引入 → 组件解析失败，弹窗序列/诱导序列/闪电条从未渲染
import WelcomeStack from './components/popup/WelcomeStack.vue'
import OnboardingHost from './components/onboarding/OnboardingHost.vue'
import FlashAlert from './components/home/FlashAlert.vue'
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
