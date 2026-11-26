<script setup>
/**
 * 通用按钮 —— 对标 uView Plus `uv-button`
 * 支持：主色渐变 / 幽灵 / 圆角 / 禁用 / 加载 / 尺寸
 */
const props = defineProps({
  type: { type: String, default: 'primary' }, // primary | gradient | ghost | plain | danger | text
  size: { type: String, default: 'md' },      // sm | md | lg
  shape: { type: String, default: 'round' },   // round | square | circle
  block: Boolean,
  disabled: Boolean,
  loading: Boolean,
  customStyle: { type: [String, Object], default: '' },
})
</script>

<template>
  <button
    class="app-btn"
    :class="[
      `app-btn--${type}`,
      `app-btn--${size}`,
      shape !== 'round' ? `app-btn--${shape}` : '',
      { 'is-block': block, 'is-disabled': disabled || loading },
    ]"
    :disabled="disabled || loading"
    :style="customStyle"
  >
    <span v-if="loading" class="app-btn__spinner" />
    <span class="app-btn__text"><slot /></span>
  </button>
</template>

<style scoped>
.app-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8rpx;
  border: none;
  outline: none;
  font-family: inherit;
  font-weight: var(--fw-medium);
  cursor: pointer;
  transition: transform 0.16s ease, opacity 0.16s ease, box-shadow 0.16s ease;
  -webkit-tap-highlight-color: transparent;
}

.app-btn--sm { height: 56rpx; padding: 0 24rpx; font-size: var(--fs-sm); border-radius: var(--radius-md); }
.app-btn--md { height: 72rpx; padding: 0 32rpx; font-size: var(--fs-base); border-radius: var(--radius-lg); }
.app-btn--lg { height: 88rpx; padding: 0 40rpx; font-size: var(--fs-xl); border-radius: var(--radius-2xl); }

.app-btn--primary { background: var(--brand-primary); color: var(--c-on-light); }
.app-btn--gradient {
  background: var(--brand-gradient);
  color: var(--c-on-light);
  box-shadow: var(--shadow-brand);
}
.app-btn--ghost { background: var(--brand-primary-light); color: var(--brand-primary-text); }
.app-btn--plain { background: var(--bg-card-solid); color: var(--text-primary); border: 1rpx solid var(--border-color-strong); }
.app-btn--danger { background: var(--c-solid-danger); color: var(--text-inverse); }
.app-btn--text { background: transparent; color: var(--brand-primary-text); padding: 0; }

.app-btn--circle { border-radius: 50%; width: 72rpx; height: 72rpx; padding: 0; }
.app-btn--circle.app-btn--sm { width: 56rpx; height: 56rpx; }
.app-btn--circle.app-btn--lg { width: 88rpx; height: 88rpx; }
.app-btn--square { border-radius: var(--radius-xs); }

.is-block { display: flex; width: 100%; }

.app-btn:not(.is-disabled):active { transform: scale(0.97); opacity: 0.9; }
.is-disabled { opacity: 0.5; cursor: not-allowed; }

.app-btn__spinner {
  width: 26rpx;
  height: 26rpx;
  border: 3rpx solid rgba(255, 255, 255, 0.35);
  border-top-color: #fff;
  border-radius: 50%;
  animation: app-spin 0.7s linear infinite;
}
.app-btn--ghost .app-btn__spinner,
.app-btn--text .app-btn__spinner {
  border-color: rgba(255, 169, 51, 0.3);
  border-top-color: var(--brand-primary-text);
}

@keyframes app-spin { to { transform: rotate(360deg); } }
</style>
