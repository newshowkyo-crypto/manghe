<script setup>
/** 顶部导航栏 —— 对标 uView Plus `uv-navbar`，支持返回/标题/右侧插槽 */
defineProps({
  title: { type: String, default: '' },
  back: { type: Boolean, default: true },
  fixed: { type: Boolean, default: true },
  bgColor: { type: String, default: 'var(--bg-card-solid)' },
  textColor: { type: String, default: 'var(--text-primary)' },
})
const emit = defineEmits(['click-left'])
import { useRouter } from 'vue-router'
const router = useRouter()
function onBack() {
  emit('click-left')
  if (window.history.state?.back) router.back()
  else router.replace('/')
}
</script>

<template>
  <header
    class="app-navbar"
    :class="{ 'is-fixed': fixed }"
    :style="{ background: bgColor, color: textColor }"
  >
    <button type="button" :disabled="!back" class="app-navbar__left" :aria-label="$t('common.back')" @click="onBack">
      <span v-if="back" class="app-navbar__back">‹</span>
    </button>
    <h1 class="app-navbar__title ellipsis">{{ title }}</h1>
    <div class="app-navbar__right"><slot name="right" /></div>
  </header>
</template>

<style scoped>
.app-navbar {
  position: relative;
  display: flex;
  align-items: center;
  height: var(--nav-height);
  padding: 0 var(--space-md);
  padding-top: env(safe-area-inset-top);
  box-sizing: content-box;
  z-index: var(--z-nav);
}
.app-navbar.is-fixed { position: sticky; top: 0; box-shadow: 0 1px 0 var(--divider); }
.app-navbar__left {
  background: transparent;
  border: 0;
  color: inherit;
  /* 返回键命中区 44×44（负外边距抵消，标题仍居中） */
  width: 44px;
  min-height: 44px;
  margin-left: -10px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.app-navbar__back {
  font-size: 52rpx;
  line-height: 1;
  font-weight: 300;
}
.app-navbar__title {
  flex: 1;
  text-align: center;
  font-size: var(--fs-xl);
  font-weight: var(--fw-bold);
  margin: 0;
}
.app-navbar__right {
  width: 44px;
  display: flex;
  justify-content: flex-end;
}
</style>
