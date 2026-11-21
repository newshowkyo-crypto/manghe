<script setup>
/** 单元格 —— 对标 uView Plus `uv-cell` / `uv-cell-group` */
defineProps({
  title: { type: String, default: '' },
  value: { type: String, default: '' },
  label: { type: String, default: '' },
  icon: { type: String, default: '' },
  arrow: { type: Boolean, default: false },
  border: { type: Boolean, default: true },
  customStyle: { type: [String, Object], default: '' },
})
const emit = defineEmits(['click'])
</script>

<template>
  <div class="app-cell" :class="{ 'is-border': border }" :style="customStyle" @tap="emit('click')">
    <div class="app-cell__icon" v-if="icon">{{ icon }}</div>
    <div class="app-cell__body">
      <div class="app-cell__title">{{ title }}</div>
      <div class="app-cell__label" v-if="label">{{ label }}</div>
    </div>
    <div class="app-cell__value">
      <slot name="value">{{ value }}</slot>
    </div>
    <span v-if="arrow" class="app-cell__arrow">›</span>
  </div>
</template>

<style scoped>
.app-cell {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  padding: 26rpx 0;
  background: transparent;
}
.app-cell.is-border { border-bottom: 1rpx solid var(--divider); }
.app-cell.is-border:last-child { border-bottom: none; }
.app-cell__icon { font-size: 36rpx; width: 48rpx; text-align: center; }
.app-cell__body { flex: 1; min-width: 0; }
.app-cell__title { font-size: var(--fs-base); color: var(--text-primary); }
.app-cell__label { font-size: var(--fs-xs); color: var(--text-placeholder); margin-top: 4rpx; }
.app-cell__value {
  font-size: var(--fs-md);
  color: var(--text-secondary);
  max-width: 50%;
  text-align: right;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.app-cell__arrow { color: var(--text-disabled); font-size: 36rpx; margin-left: 4rpx; }
</style>
