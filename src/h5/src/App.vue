<template>
  <router-view />
  <PwaUpdatePrompt />
  <PwaInstallPrompt />
  <WelcomeStack />
  <OnboardingHost />
  <FlashAlert />
</template>

<script setup>
import { onMounted, watch, nextTick } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
// F02：启动刷新活动币种（登录→wallet.currency；匿名→region-policy 国别映射）
import { refreshCurrency } from './utils/currency-store'
// J25/J26/C08 三个全局宿主此前只在模板里写了标签、脚本未引入 → 组件解析失败，弹窗序列/诱导序列/闪电条从未渲染
import WelcomeStack from './components/popup/WelcomeStack.vue'
import OnboardingHost from './components/onboarding/OnboardingHost.vue'
import FlashAlert from './components/home/FlashAlert.vue'
onMounted(() => { refreshCurrency().catch(() => {}) })

// 页面标题：此前所有页面的 <title> 都是同一个品牌名（浏览器标签页、历史记录、分享卡片里分不出页面）。
// 页面标题取各页导航栏上已经本地化好的文字；没有导航栏的五个底部标签页取标签栏文案
const route = useRoute()
const { t, locale } = useI18n()
const BRAND = 'Caja Misteriosa MX'
const TAB_TITLE = { home: 'nav.home', shop: 'nav.shop', welfare: 'nav.welfare', warehouse: 'nav.warehouse', my: 'nav.my' }
const applyTitle = () => {
  const tabKey = TAB_TITLE[route.name]
  const page = tabKey ? t(tabKey) : (document.querySelector('.van-nav-bar__title')?.textContent || '').trim()
  document.title = page ? `${page} · ${BRAND}` : BRAND
}
watch(() => route.fullPath, () => { nextTick(applyTitle) })
watch(locale, () => { nextTick(applyTitle) })
onMounted(() => { nextTick(applyTitle) })
</script>

<style>
* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}
body {
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  /* 取主题令牌：原先写死 #f5f5f5 / #333，只靠 styles/tokens.css 排在后面才被盖住；
     一旦样式加载顺序变化，暗色主题下整页都会变成「深灰字压浅灰底」 */
  background: var(--bg-page);
  color: var(--text-primary);
}
#app {
  max-width: 500px;
  margin: 0 auto;
  min-height: 100vh;
}
</style>
