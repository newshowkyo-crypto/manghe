<template>
  <div class="rg-mask">
    <div class="rg-card">
      <div class="rg-lock">🔒</div>
      <p class="rg-text">{{ cfg.text || 'Crea tu cuenta para abrir' }}</p>
      <button class="rg-cta" @click="$emit('cta')">{{ cfg.cta || 'Crear cuenta' }}</button>
      <button class="rg-close" @click="$emit('close')">✕</button>
    </div>
  </div>
</template>

<script>
// 注册门（J25 #5）：未注册点击任意盒触发（window 事件 mx:open-gate 由盒卡片派发）
export default { name: 'RegisterGate', props: ['cfg'] }
</script>

<style scoped>
.rg-mask { position: fixed; inset: 0; background: rgba(0,0,0,.6); display: flex; align-items: center; justify-content: center; z-index: 9992; }
.rg-card { position: relative; background: var(--bg-card-solid); border-radius: 16px; padding: 26px 24px; max-width: 320px; width: 88%; text-align: center; }
.rg-lock { font-size: 40px; }
.rg-text { font-size: 16px; font-weight: 700; margin: 10px 0 16px; color: var(--text-primary); }
.rg-cta { width: 100%; background: linear-gradient(90deg,#7c3aed,#5b21b6); color: #fff; border: none; border-radius: 10px; padding: 13px; font-weight: 800; font-size: 16px; cursor: pointer; }
.rg-close { position: absolute; top: 10px; right: 12px; background: none; border: none; font-size: 16px; color: var(--text-secondary); cursor: pointer; }
</style>
