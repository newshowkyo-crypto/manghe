<template>
  <!-- 注册后诱导序列宿主（任务卡 J26 / M18）：T+0 splash → 首开引导 → T+5min 逼充 → 首充 boost → 回收 tip -->
  <div>
    <!-- T+0 全屏金光到账 -->
    <div v-if="splash" class="ob-splash">
      <div class="ob-card">
        <div class="ob-rays">✨</div>
        <h2>¡$20 MXN en tu cuenta!</h2>
        <p>Tu saldo de bienvenida ya está disponible</p>
        <button class="ob-btn" @click="splash = false; goOpen()">Abrir tu primera caja</button>
        <button class="ob-skip" @click="splash = false">Ahora no</button>
      </div>
    </div>

    <!-- 首开引导（未首开） -->
    <div v-else-if="st && !st.first_open_done && showGuide" class="ob-guide">
      <span>👆 {{ guideText }}</span>
      <button class="ob-mini" @click="showGuide = false">✕</button>
    </div>

    <!-- T+5min 未充逼充横幅（券锁定中） -->
    <div v-else-if="st && st.urge_recharge" class="ob-urge">
      Tu $20 expira en <b>{{ lockLeft }}</b> — recarga para abrir la caja Premium
      <button class="ob-mini" @click="dismiss('urge')">✕</button>
      <button class="ob-charge" @click="$router.push('/pay/mx')">Recargar</button>
    </div>

    <!-- 首充完成 → Premium 入口 + x2 -->
    <div v-else-if="st && st.first_deposit.deposited && !dismissed.boost" class="ob-boost">
      ¡Recarga lista! Apertura Premium x2 desbloqueada
      <button class="ob-mini" @click="dismiss('boost')">✕</button>
    </div>
  </div>
</template>

<script>
// 时序宿主：状态一律来自后端 onboarding_state（避免前端自算时区/多端不一致）
import api from '../../utils/api'

export default {
  name: 'OnboardingHost',
  data() { return { st: null, splash: false, showGuide: false, dismissed: { urge: false, boost: false }, lockTimer: null } },
  computed: {
    guideText() { return 'Abre tu primera caja y gana premios reales' },
    lockLeft() {
      const until = this.st && this.st.welcome && this.st.welcome.locked_until
      if (!until) return '30:00'
      const s = Math.max(0, Math.floor((new Date(until).getTime() - Date.now()) / 1000))
      return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
    },
  },
  async mounted() {
    if (!localStorage.getItem('token')) return
    try {
      const r = await api.get('/member/onboarding_state')
      this.st = r.data
      // T+0 splash：刚发放（锁定中）且本次会话未展示
      if (this.st.welcome && this.st.welcome.locked_until && !sessionStorage.getItem('ob_splash_shown')) {
        this.splash = true
        sessionStorage.setItem('ob_splash_shown', '1')
        this.confetti()
      }
      if (!this.st.first_open_done) setTimeout(() => { this.showGuide = true }, 4000)
    } catch (e) { /* 未登录/失败不打扰 */ }
  },
  methods: {
    goOpen() { this.$router.push('/shop') },
    dismiss(k) { this.dismissed[k] = true },
    confetti() {
      // 中奖特效（vendor/confetti-js 静态引用；音效开关存 localStorage）
      try {
        const s = document.createElement('script')
        s.src = '/static/vendor/confetti-js.js'
        s.onload = () => {
          try {
            if (window.ConfettiGenerator) {
              const gen = new window.ConfettiGenerator({ target: 'ob-confetti-canvas', max: 80 })
              gen.render()
              setTimeout(() => gen.clear(), 3500)
              const canvas = document.createElement('canvas')
              canvas.id = 'ob-confetti-canvas'
              canvas.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:9993'
              document.body.appendChild(canvas)
            }
          } catch (e) { /* ignore */ }
        }
        document.head.appendChild(s)
      } catch (e) { /* ignore */ }
    },
  },
}
</script>

<style scoped>
.ob-splash { position: fixed; inset: 0; background: radial-gradient(circle at 50% 40%, rgba(253,224,71,.25), rgba(0,0,0,.75)); display: flex; align-items: center; justify-content: center; z-index: 9994; }
.ob-card { background: linear-gradient(160deg,#fff8dc,#fff); border-radius: 18px; padding: 30px 26px; max-width: 340px; width: 88%; text-align: center; box-shadow: 0 20px 60px rgba(253,224,71,.35); }
.ob-rays { font-size: 52px; animation: obSpin 2.4s linear infinite; }
@keyframes obSpin { from { transform: rotate(0); } to { transform: rotate(360deg); } }
.ob-card h2 { color: #b45309; font-size: 24px; margin: 8px 0 4px; }
.ob-card p { color: #6b7280; font-size: 13px; margin-bottom: 16px; }
.ob-btn { width: 100%; background: linear-gradient(90deg,#f59e0b,#fbbf24); color: #4a2c00; border: none; border-radius: 12px; padding: 14px; font-size: 16px; font-weight: 800; cursor: pointer; }
.ob-skip { background: none; border: none; color: #999; margin-top: 10px; font-size: 13px; cursor: pointer; }
.ob-guide { position: fixed; left: 12px; right: 12px; bottom: 76px; background: #7c3aed; color: #fff; border-radius: 12px; padding: 12px 14px; font-size: 14px; z-index: 9975; display: flex; align-items: center; gap: 8px; }
.ob-urge { position: fixed; left: 12px; right: 12px; bottom: 76px; background: #fff3c4; color: #7a5b00; border-radius: 12px; padding: 12px 14px; font-size: 13px; z-index: 9975; display: flex; align-items: center; gap: 8px; font-weight: 600; }
.ob-charge { margin-left: auto; background: #ee0a24; color: #fff; border: none; border-radius: 8px; padding: 8px 12px; font-weight: 700; cursor: pointer; }
.ob-boost { position: fixed; left: 12px; right: 12px; bottom: 76px; background: #16a34a; color: #fff; border-radius: 12px; padding: 12px 14px; font-size: 14px; z-index: 9975; display: flex; align-items: center; gap: 8px; }
.ob-mini { margin-left: auto; background: none; border: none; color: inherit; opacity: .7; cursor: pointer; }
</style>
