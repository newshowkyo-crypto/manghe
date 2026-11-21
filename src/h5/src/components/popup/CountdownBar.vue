<template>
  <div class="cb-bar">
    ⏳ {{ (cfg.text || 'Tu caja GRATIS expira en {mmss}').replace('{mmss}', mmss) }}
  </div>
</template>

<script>
// 倒计时横幅（J25 #2）：进站即计时（sessionStorage 持久），注册后锁定消失（父组件已按登录态裁剪）
import api from '../../utils/api'

export default {
  name: 'CountdownBar',
  props: ['cfg'],
  data() { return { deadline: 0, now: Date.now(), timer: null } },
  computed: {
    mmss() {
      const left = Math.max(0, Math.floor((this.deadline - this.now) / 1000))
      const m = String(Math.floor(left / 60)).padStart(2, '0')
      const s = String(left % 60).padStart(2, '0')
      return `${m}:${s}`
    },
  },
  mounted() {
    const KEY = 'welcome_deadline'
    let d = Number(sessionStorage.getItem(KEY) || 0)
    if (!d || d < Date.now()) { d = Date.now() + (this.cfg.seconds || 899) * 1000; sessionStorage.setItem(KEY, String(d)) }
    this.deadline = d
    this.timer = setInterval(() => { this.now = Date.now() }, 1000)
    void api
  },
  beforeUnmount() { clearInterval(this.timer) },
}
</script>

<style scoped>
.cb-bar { position: sticky; top: 0; z-index: 9980; background: #fff3c4; color: #7a5b00; font-weight: 700; font-size: 13px; text-align: center; padding: 8px 12px; }
</style>
