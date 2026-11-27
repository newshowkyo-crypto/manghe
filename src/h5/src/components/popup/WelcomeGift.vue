<template>
  <div class="wg-mask">
    <div class="wg-card">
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
.wg-cta { width: 100%; background: var(--brand-primary); color: var(--c-on-light); border: none; border-radius: 10px; padding: 13px; font-size: 16px; font-weight: 800; cursor: pointer; }
.wg-close { position: absolute; top: 10px; right: 12px; background: none; border: none; font-size: 16px; color: var(--text-secondary); cursor: pointer; }
</style>
