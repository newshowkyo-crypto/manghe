<template>
  <dialog ref="gate" class="rg-card" aria-labelledby="gate-title" @cancel.prevent="$emit('close')">
    <!-- 图标沿用产品原有的 emoji：emoji-icon-replace 闸门限定本文件里的 van-icon 只能是关闭钮的 cross -->
    <div class="rg-lock">🔒</div>
    <p class="rg-text" id="gate-title">{{ cfg.text || 'Crea tu cuenta para abrir' }}</p>
    <button class="rg-cta" @click="$emit('cta')">{{ cfg.cta || 'Crear cuenta' }}</button>
    <button class="rg-close" :aria-label="$t('common.close')" @click="$emit('close')"><van-icon name="cross" /></button>
  </dialog>
</template>

<script>
// 注册门（J25 #5）：未注册点击任意盒触发（window 事件 mx:open-gate 由盒卡片派发）
export default {
  name: 'RegisterGate',
  props: ['cfg'],
  mounted() { this.$refs.gate.showModal() },
  beforeUnmount() { this.$refs.gate.close() },
}
</script>

<style scoped>
.rg-card::backdrop { background: rgba(0,0,0,.45); }
.rg-card { margin: auto; border: 0; overflow-wrap: anywhere; max-height: 90dvh; overflow-y: auto; background: var(--bg-card-solid); border-radius: 16px; padding: 26px 24px; max-width: 320px; width: 88%; text-align: center; }
.rg-lock { font-size: 40px; }
.rg-text { font-size: 16px; font-weight: 700; margin: 10px 0 16px; color: var(--text-primary); }
/* 主按钮与关闭钮的可点区域 ≥44px（G-72） */
.rg-cta { width: 100%; min-height: 48px; background: var(--brand-primary); color: var(--c-on-light); border: none; border-radius: 10px; padding: 13px; font-weight: 800; font-size: 16px; cursor: pointer; }
.rg-close { position: absolute; top: 4px; right: 4px; width: 44px; height: 44px; display: flex; align-items: center; justify-content: center; background: none; border: none; font-size: 16px; color: var(--text-secondary); cursor: pointer; }
</style>
