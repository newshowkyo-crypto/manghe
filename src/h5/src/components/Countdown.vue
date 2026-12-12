<template>
  <div class="countdown" v-if="remain > 0">
    ⏱ {{ mmss }}
  </div>
  <div class="countdown expired" v-else>⏱ {{ expiredText }}</div>
</template>

<script>
// 通用倒计时（凭证 30 分钟过期等；J22）
export default {
  name: 'CountdownV',
  props: { until: { type: Number, required: true }, expiredText: { type: String, default: 'Expirado' } },
  data() { return { now: Date.now(), timer: null } },
  computed: {
    remain() { return Math.max(0, Math.floor((this.until - this.now) / 1000)) },
    mmss() {
      const m = Math.floor(this.remain / 60)
      const s = this.remain % 60
      return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    },
  },
  mounted() {
    this.timer = setInterval(() => { this.now = Date.now() }, 1000)
  },
  beforeUnmount() { clearInterval(this.timer) },
}
</script>

<style scoped>
.countdown { font-variant-numeric: tabular-nums; font-weight: 700; color: var(--danger); margin: 10px 0; font-size: 16px; }
.countdown.expired { color: var(--text-secondary); font-weight: 400; }
</style>
