<script setup>
/** 空状态 —— 对标 uView Plus `uv-empty` */
defineProps({
  text: { type: String, default: '' },
  icon: { type: String, default: '📦' },
  size: { type: Number, default: 120 },
})
</script>

<template>
  <div class="app-empty">
    <div class="app-empty__icon" :style="{ fontSize: size / 2 + 'rpx' }">{{ icon }}</div>
    <div class="app-empty__text">{{ text }}</div>
    <slot />
  </div>
</template>

<style scoped>
.app-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 80rpx 40rpx;
}
.app-empty__icon {
  opacity: 0.35;
  line-height: 1;
  margin-bottom: 24rpx;
}
.app-empty__text {
  font-size: var(--fs-md);
  color: var(--text-placeholder);
}
</style>
