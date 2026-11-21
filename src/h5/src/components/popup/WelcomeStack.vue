<template>
  <!-- 注册前弹窗序列（任务卡 J25 / M17）：配置驱动 + 优先级互斥排队 -->
  <template v-if="current">
    <WelcomeGift v-if="current.key === 'welcome_gift'" :cfg="current" @cta="goRegister" @close="next" />
    <ExitRetain v-else-if="current.key === 'exit_retain'" :cfg="current" @cta="goRegister" @close="next" />
    <RegisterGate v-else-if="current.key === 'register_gate'" :cfg="current" @cta="goRegister" @close="next" />
    <CountdownBar v-else-if="current.key === 'countdown_bar'" :cfg="current" />
    <WinnersToast v-else-if="current.key === 'winners_toast'" :cfg="current" :winners="winners" />
  </template>
</template>

<script>
import WelcomeGift from './WelcomeGift.vue'
import CountdownBar from './CountdownBar.vue'
import WinnersToast from './WinnersToast.vue'
import ExitRetain from './ExitRetain.vue'
import RegisterGate from './RegisterGate.vue'
import api from '../../utils/api'

// 优先级：welcome_gift(1) > exit_retain(2) > countdown_bar(3) > winners_toast(4) > register_gate(0=事件触发)
export default {
  name: 'WelcomeStack',
  components: { WelcomeGift, CountdownBar, WinnersToast, ExitRetain, RegisterGate },
  data() {
    return {
      queue: [],      // 待显示弹窗（按优先级排序）
      current: null,  // 当前展示
      winners: [],
      shown: new Set(),
    }
  },
  async mounted() {
    try {
      const r = await api.get('/popup/config')
      if (!r.data || !r.data.enabled) return
      this.queue = [...(r.data.popups || [])]
        .filter((p) => p.enabled && p.priority > 0)
        .sort((a, b) => a.priority - b.priority)
      this.winners = r.data.winners || []
      this.next()
      // register_gate：点击任意盒子触发（最低优先级，事件驱动）
      window.addEventListener('mx:open-gate', () => {
        if (!this.queue.some((p) => p.key === 'register_gate') && !this.shown.has('register_gate')) {
          const gate = (this.queue.length ? this.queue : [{ key: 'register_gate', priority: 0 }])
          if (!gate.some((p) => p.key === 'register_gate')) this.queue.push({ key: 'register_gate', priority: 0, text: 'Crea tu cuenta para abrir', cta: 'Crear cuenta' })
          if (!this.current) this.next()
        } else if (!this.current) this.next()
      })
    } catch (e) { /* 配置失败不打扰 */ }
  },
  methods: {
    next() {
      if (this.current) this.shown.add(this.current.key)
      this.current = null
      const nextP = this.queue.shift()
      if (!nextP) return
      // 延迟触发（welcome_gift delay_sec）
      const delay = nextP.key === 'welcome_gift' ? (nextP.delay_sec || 3) * 1000 : 0
      setTimeout(() => {
        // countdown_bar/winners_toast 是常驻/循环型：显示后立刻排队后续
        if (nextP.key === 'winners_toast') {
          this.current = nextP
          setTimeout(() => this.next(), 8000)
          return
        }
        if (nextP.key === 'countdown_bar') {
          this.current = nextP
          setTimeout(() => this.next(), 100) // 横幅常驻，继续队列
          return
        }
        this.current = nextP
      }, delay)
    },
    goRegister() {
      if (this.current) this.shown.add(this.current.key)
      this.current = null
      this.queue = []
      this.$router && this.$router.push('/login')
    },
  },
}
</script>
