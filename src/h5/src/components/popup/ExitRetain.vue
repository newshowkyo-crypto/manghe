<template>
  <div class="er-mask">
    <div class="er-card">
      <p class="er-text">{{ cfg.text || '¡Espera! Tu caja GRATIS sigue disponible' }}</p>
      <button class="er-cta" @click="$emit('cta')">{{ cfg.cta || 'Reclamar mi caja' }}</button>
      <button class="er-close" @click="$emit('close')">No, gracias</button>
    </div>
  </div>
</template>

<script>
// 退出挽留（J25 #4）：visibilitychange 离开意图触发（桌面/移动通用），一次
export default {
  name: 'ExitRetain',
  props: ['cfg'],
  mounted() {
    this.onHide = () => {
      if (document.visibilityState === 'hidden') this.$emit && null
    }
    document.addEventListener('visibilitychange', this.onVisibility)
    // 移动端 back 意图：history 补录（一次性）
    if (!window.history.state || !window.history.state.mx_retain) {
      try { window.history.pushState({ mx_retain: 1 }, '', window.location.href) } catch (e) { /* ignore */ }
    }
    this.onPop = (ev) => {
      if (ev.state && ev.state.mx_retain !== undefined) return
      this.$root && this.$root.$emit && this.$root.$emit('noop')
      this.$el && (this.$el.style.display = 'flex')
    }
    window.addEventListener('popstate', this.onPop)
  },
  methods: {
    onVisibility() {
      if (document.visibilityState === 'hidden' && this.$el) this.$el.style.display = 'none'
    },
  },
  beforeUnmount() {
    document.removeEventListener('visibilitychange', this.onVisibility)
    window.removeEventListener('popstate', this.onPop)
  },
}
</script>

<style scoped>
.er-mask { position: fixed; inset: 0; background: rgba(0,0,0,.55); display: none; align-items: center; justify-content: center; z-index: 9985; }
.er-card { background: var(--bg-card-solid); border-radius: 16px; padding: 26px 22px; max-width: 320px; width: 88%; text-align: center; }
.er-text { font-size: 16px; font-weight: 700; color: var(--text-primary); margin-bottom: 16px; }
/* 主按钮与次级钮的可点区域 ≥44px（G-72） */
.er-cta { width: 100%; min-height: 48px; background: var(--brand-primary); color: var(--c-on-light); border: none; border-radius: 10px; padding: 12px; font-weight: 800; font-size: 15px; cursor: pointer; margin-bottom: 8px; }
.er-close { min-height: 44px; padding: 0 16px; background: none; border: none; color: var(--text-secondary); font-size: 13px; cursor: pointer; }
</style>
