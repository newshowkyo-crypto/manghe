<template>
  <dialog ref="sheet" class="wg-card" aria-labelledby="welcome-text" @cancel.prevent="$emit('close')">
    <img class="wg-gift" src="/assets/mx/box/8011.webp" alt="" />
    <p id="welcome-text" class="wg-text">{{ cfg.text || '¡Bienvenido! Tu primera caja gratis te espera' }}</p>
    <button class="wg-cta" @click="$emit('cta')">{{ cfg.cta || 'Reclamar' }}</button>
    <button class="wg-close" :aria-label="$t('common.close')" @click="$emit('close')"><van-icon name="cross" /></button>
  </dialog>
</template>

<script>
// 进站欢迎弹窗（J25 #1）
export default {
  name: 'WelcomeGift',
  props: ['cfg'],
  mounted() { this.$refs.sheet.showModal() },
  beforeUnmount() { this.$refs.sheet.close() },
}
</script>

<style scoped>
.wg-card::backdrop { background: rgba(0,0,0,.38); }
.wg-card[open] {
  position: fixed;
  inset: auto 0 0;
  margin: 0 auto;
  border: none;
  display: grid;
  grid-template-columns: 68px 1fr;
  align-items: center;
  gap: 16px;
  background: var(--bg-card-solid);
  border-radius: 22px 22px 0 0;
  padding: 24px 20px calc(20px + env(safe-area-inset-bottom));
  max-width: 500px;
  width: 100%;
  max-height: 95dvh;
  overflow: auto;
}
.wg-gift { width: 68px; border-radius: 12px; }
.wg-text { font-size: 17px; line-height: 1.35; font-weight: 700; padding-inline-end: 24px; color: var(--text-primary); }
/* 主按钮与关闭钮的可点区域 ≥44px（G-72） */
.wg-cta { grid-column: 1 / -1; width: 100%; min-height: 48px; background: var(--brand-primary); color: var(--c-on-light); border: none; border-radius: 10px; padding: 13px; font-size: 16px; font-weight: 800; cursor: pointer; }
.wg-close { position: absolute; top: 4px; inset-inline-end: 4px; width: 44px; height: 44px; display: flex; align-items: center; justify-content: center; background: none; border: none; font-size: 16px; color: var(--text-secondary); cursor: pointer; }
</style>
