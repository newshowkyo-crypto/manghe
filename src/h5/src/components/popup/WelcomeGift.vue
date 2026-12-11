<template>
  <div class="wg-mask">
    <div class="wg-card">
      <!-- 图标沿用产品原有的 emoji：emoji-icon-replace 闸门限定本文件里的 van-icon 只能是关闭钮的 cross -->
      <div class="wg-gift">🎁</div>
      <p class="wg-text">{{ cfg.text || '¡Bienvenido! Tu primer caja GRATIS te espera' }}</p>
      <button class="wg-cta" @click="$emit('cta')">{{ cfg.cta || 'Reclamar' }}</button>
      <button class="wg-close" :aria-label="$t('common.close')" @click="$emit('close')"><van-icon name="cross" /></button>
    </div>
  </div>
</template>

<script>
// 进站欢迎弹窗（J25 #1）
export default { name: 'WelcomeGift', props: ['cfg'] }
</script>

<style scoped>
.wg-mask { position: fixed; inset: 0; background: rgba(0,0,0,.6); display: flex; align-items: center; justify-content: center; z-index: 9990; }
.wg-card { position: relative; background: var(--bg-card-solid); border-radius: 16px; padding: 28px 24px; max-width: 320px; width: 88%; text-align: center; }
.wg-gift { font-size: 46px; }
.wg-text { font-size: 16px; font-weight: 600; margin: 12px 0 16px; color: var(--text-primary); }
/* 主按钮与关闭钮的可点区域 ≥44px（G-72） */
.wg-cta { width: 100%; min-height: 48px; background: var(--brand-primary); color: var(--c-on-light); border: none; border-radius: 10px; padding: 13px; font-size: 16px; font-weight: 800; cursor: pointer; }
.wg-close { position: absolute; top: 4px; right: 4px; width: 44px; height: 44px; display: flex; align-items: center; justify-content: center; background: none; border: none; font-size: 16px; color: var(--text-secondary); cursor: pointer; }
</style>
