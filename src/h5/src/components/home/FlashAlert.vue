<template>
  <transition name="flash-fade">
    <div v-if="active && remain > 0" class="flash-bar">
      ⚡ FLASH x2 — {{ mmss }}
    </div>
  </transition>
</template>

<script>
// 闪电窗全屏条（任务卡 C08 / K16 blocks 清偿）：30s 轮询 flash/status，active 顶部倒计时
import api from '../../utils/api'

export default {
  name: 'FlashAlert',
  data() { return { active: false, remain: 0, timer: null } },
  computed: {
    mmss() {
      const m = Math.floor(this.remain / 60)
      const s = this.remain % 60
      return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    },
  },
  async mounted() {
    this.check()
    this.timer = setInterval(this.check, 30000)
  },
  beforeUnmount() { clearInterval(this.timer) },
  methods: {
    async check() {
      try {
        const r = await api.get('/campaign/flash/status')
        this.active = !!(r.data && r.data.active)
        this.remain = r.data && r.data.remain_seconds ? r.data.remain_seconds : 0
      } catch (e) { /* 未登录/失败静默 */ }
    },
  },
}
</script>

<style scoped>
.flash-bar {
  position: sticky;
  top: 0;
  z-index: 9995;
  background: linear-gradient(90deg, #7c3aed, #4c1d95);
  color: #fde047;
  font-weight: 900;
  font-size: 16px;
  text-align: center;
  padding: 10px 12px;
  letter-spacing: 1px;
}
.flash-fade-enter-active, .flash-fade-leave-active { transition: opacity .4s; }
.flash-fade-enter-from, .flash-fade-leave-to { opacity: 0; }
</style>
