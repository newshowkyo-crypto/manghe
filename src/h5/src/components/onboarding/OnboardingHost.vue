<template>
  <!-- 注册后诱导序列宿主（任务卡 J26 / M18）：T+0 splash → 首开引导 → T+5min 逼充 → 首充 boost → 回收 tip -->
  <div>
    <!-- T+0 全屏金光到账 -->
    <div v-if="splash" class="ob-splash">
      <div class="ob-card">
        <!-- 图标沿用产品原有的 emoji：emoji-icon-replace 闸门限定本文件里的 van-icon 只能是关闭钮的 cross -->
        <div class="ob-rays">✨</div>
        <h2>¡{{ fmtMinor(2000) }} en tu cuenta!</h2>
        <p>Tu saldo de bienvenida ya está disponible</p>
        <button class="ob-btn" @click="splash = false; goOpen()">Abrir tu primera caja</button>
        <button class="ob-skip" @click="splash = false">Ahora no</button>
      </div>
    </div>

    <!-- 首开引导（未首开）：点条身去首页开盒并立即收起；不点则 10 秒自动收起 -->
    <div v-else-if="guideTurn && !dismissed.guide" class="ob-guide" :style="barStyle" @click="dismiss('guide'); $router.push('/')">
      <span>👆 {{ guideText }}</span>
      <button class="ob-mini" :aria-label="$t('common.close')" @click.stop="dismiss('guide')"><van-icon name="cross" /></button>
    </div>

    <!-- T+5min 未充逼充横幅（券锁定中）：点条身或「Recargar」去充值并立即收起；不点则 10 秒自动收起 -->
    <div v-else-if="urgeTurn && !dismissed.urge" class="ob-urge" :style="barStyle" @click="dismiss('urge'); $router.push('/pay/mx')">
      <span>Tus {{ fmtMinor(2000) }} expiran en <b>{{ lockLeft }}</b> — recarga para abrir la caja Premium</span>
      <button class="ob-mini" :aria-label="$t('common.close')" @click.stop="dismiss('urge')"><van-icon name="cross" /></button>
      <button class="ob-charge" @click.stop="dismiss('urge'); $router.push('/pay/mx')">Recargar</button>
    </div>

    <!-- 首充完成 → Premium 入口 + x2：点条身去首页并立即收起；关闭 / 点击 / 10 秒自动收起后持久记住 -->
    <div v-else-if="boostTurn && !dismissed.boost" class="ob-boost" :style="barStyle" @click="dismiss('boost'); $router.push('/')">
      ¡Recarga lista! Apertura Premium x2 desbloqueada
      <button class="ob-mini" :aria-label="$t('common.close')" @click.stop="dismiss('boost')"><van-icon name="cross" /></button>
    </div>
  </div>
</template>

<script>
// 时序宿主：状态一律来自后端 onboarding_state（避免前端自算时区/多端不一致）
import api from '../../utils/api'
import { fmtMinor } from '../../utils/money' // N33：金额经币种格式化

// 这些页面上不出现诱导浮条
const QUIET_ROUTES = ['selfExclusion']

export default {
  name: 'OnboardingHost',
  data() {
    return {
      st: null, splash: false, showGuide: false, barInset: 12,
      // 会话内收起标记：guide / urge 不持久化；boost 读回上次收起时落盘的标记（刷新后不再出现）
      dismissed: { guide: false, urge: false, boost: localStorage.getItem('ob_dismissed_boost') === '1' },
      timers: { guideDelay: null, guide: null, urge: null, boost: null, place: null },
    }
  },
  computed: {
    guideText() { return 'Abre tu primera caja y gana premios reales' },
    // 浮条不出现的页面（按路由名）。路由从全局属性上取：无路由环境下访问 this.$route 会被 Vue 当成未定义的实例属性并告警
    barAllowed() { return !QUIET_ROUTES.includes(this.$ && this.$.appContext.config.globalProperties.$route && this.$.appContext.config.globalProperties.$route.name) },
    // 三条浮条共用的定位：贴在页面底部固定栏的上方（barInset 由 placeBar 实测）
    barStyle() { return { bottom: this.barInset + 'px' } },
    lockLeft() {
      const until = this.st && this.st.welcome && this.st.welcome.locked_until
      if (!until) return '30:00'
      const s = Math.max(0, Math.floor((new Date(until).getTime() - Date.now()) / 1000))
      return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
    },
    // 轮到哪条浮条：按「首开引导 → 逼充 → 首充 boost」的优先级，前一条还在屏上时轮不到后面的；T+0 弹窗盖着时都不算。
    // 这里不含本条自身的收起标记（dismissed.*），由模板与 watch 各自判
    // 自愿排除页是负责任游戏页面：不在这一页提示「开你的第一个箱子」/「去充值」（三条浮条都不出现）
    guideTurn() { return this.barAllowed && !this.splash && !!this.st && !this.st.first_open_done && this.showGuide },
    urgeTurn() { return this.barAllowed && !this.splash && !(this.guideTurn && !this.dismissed.guide) && !!this.st && !!this.st.urge_recharge },
    boostTurn() { return this.barAllowed && !this.splash && !(this.guideTurn && !this.dismissed.guide) && !(this.urgeTurn && !this.dismissed.urge) && !!this.st && this.st.first_deposit.deposited },
  },
  watch: {
    // 浮条在屏上才起 10 秒自动收起；被 T+0 弹窗 / 前序浮条顶掉时撤掉，回来重新计时
    guideTurn(v) {
      clearTimeout(this.timers.guide)
      if (v && !this.dismissed.guide) { this.startPlacing(); this.timers.guide = setTimeout(() => this.dismiss('guide'), 10000) } else this.stopPlacingIfIdle()
    },
    urgeTurn(v) {
      clearTimeout(this.timers.urge)
      if (v && !this.dismissed.urge) { this.startPlacing(); this.timers.urge = setTimeout(() => this.dismiss('urge'), 10000) } else this.stopPlacingIfIdle()
    },
    boostTurn(v) {
      clearTimeout(this.timers.boost)
      if (v && !this.dismissed.boost) { this.startPlacing(); this.timers.boost = setTimeout(() => this.dismiss('boost'), 10000) } else this.stopPlacingIfIdle()
    },
  },
  async mounted() {
    window.addEventListener('resize', this.placeBar)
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
      if (!this.st.first_open_done) this.timers.guideDelay = setTimeout(() => { this.showGuide = true }, 4000)
    } catch (e) { /* 未登录/失败不打扰 */ }
  },
  beforeUnmount() {
    Object.values(this.timers).forEach((t) => clearTimeout(t))
    window.removeEventListener('resize', this.placeBar)
  },
  methods: {
    fmtMinor,
    goOpen() { this.$router.push('/') },
    // 浮条贴在「页面底部固定栏」的上方。各页底部栏高度不同（首页标签栏约 50px、盒子详情购买栏 160px 左右），
    // 此前 bottom 写死 76px，在盒子详情页正好压住购买按钮 —— 用户想点购买，点到的却是浮条、被带去首页。
    // 只认「固定 / 吸底定位、贴着屏幕底边、宽度过半、高度 40–320px」的元素；全屏遮罩类不算
    placeBar() {
      let h = 0
      const vh = window.innerHeight, vw = window.innerWidth
      document.querySelectorAll('#app *').forEach((el) => {
        const cs = getComputedStyle(el)
        if (cs.position !== 'fixed' && cs.position !== 'sticky') return
        const r = el.getBoundingClientRect()
        if (r.width < vw * 0.5 || r.height < 40 || r.height > 320 || r.bottom < vh - 4) return
        h = Math.max(h, r.height)
      })
      this.barInset = h ? h + 12 : 12
    },
    // 浮条在屏期间持续校准位置：浮条显不显示取决于 onboarding_state，而页面底部的购买栏要等页面自己的接口
    // 回来才渲染 —— 浮条刚出现那一刻底部栏往往还不在页面里，量到 0。浮条最多在屏 10 秒，每 400ms 量一次开销可以忽略
    startPlacing() {
      this.placeBar()
      clearInterval(this.timers.place)
      this.timers.place = setInterval(() => this.placeBar(), 400)
    },
    // 前一条浮条被顶掉、后一条紧接着顶上时两个 watch 会连续触发：确认屏上确实没有浮条了再停
    stopPlacingIfIdle() {
      if (!this.guideTurn && !this.urgeTurn && !this.boostTurn) clearInterval(this.timers.place)
    },
    // 关闭 / 点击条身 / 10 秒自动收起共用：boost 一经收起即落盘，刷新后不再出现
    dismiss(k) {
      clearTimeout(this.timers[k])
      clearInterval(this.timers.place)
      this.dismissed[k] = true
      if (k === 'boost') localStorage.setItem('ob_dismissed_boost', '1')
    },
    confetti() {
      // 中奖特效：public/static/vendor/confetti-js.js 实为 canvas-confetti（加载后挂 window.confetti）。
      // 画布必须先挂进文档，脚本到位后再按 id 取它渲染
      try {
        const canvas = document.createElement('canvas')
        canvas.id = 'ob-confetti-canvas'
        canvas.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:9993'
        document.body.appendChild(canvas)
        const s = document.createElement('script')
        s.src = '/static/vendor/confetti-js.js'
        s.onload = () => {
          try {
            const fire = window.confetti && window.confetti.create && window.confetti.create(document.getElementById('ob-confetti-canvas'), { resize: true })
            if (fire) {
              fire({ particleCount: 80 })
              setTimeout(() => fire.reset(), 3500)
            }
          } catch (e) { /* ignore */ }
        }
        s.onerror = () => canvas.remove() // 脚本加载失败：静默，撤掉刚挂的画布
        document.head.appendChild(s)
      } catch (e) { /* ignore */ }
    },
  },
}
</script>

<style scoped>
.ob-splash { position: fixed; inset: 0; background: rgba(0,0,0,.45); display: flex; align-items: center; justify-content: center; z-index: 9994; }
.ob-card { background: var(--bg-card-solid); max-height: 90dvh; overflow: auto; border-radius: 18px; padding: 30px 26px; max-width: 340px; width: 88%; text-align: center; box-shadow: var(--shadow-float); }
/* 暗色主题卡片随主题变深，卡内随主题取值的文字令牌才压得住 */
.ob-rays { font-size: 52px; animation: obSpin 2.4s linear infinite; }
@keyframes obSpin { from { transform: rotate(0); } to { transform: rotate(360deg); } }
.ob-card h2 { color: var(--brand-primary-text); font-size: 24px; margin: 8px 0 4px; }
.ob-card p { color: var(--text-secondary); font-size: 13px; margin-bottom: 16px; }
/* 主按钮与跳过钮的可点区域 ≥44px（G-72） */
.ob-btn { width: 100%; min-height: 48px; background: var(--brand-primary); color: var(--c-on-light); border: none; border-radius: 12px; padding: 12px 14px; font-size: 16px; font-weight: 800; cursor: pointer; }
.ob-skip { min-height: 44px; padding: 0 16px; background: none; border: none; color: var(--text-secondary); margin-top: 10px; font-size: 13px; cursor: pointer; }
/* 三条浮条的 bottom 只是兜底值：实际位置由 placeBar 按当前页面底部固定栏的高度实测后内联给出 */
.ob-guide, .ob-urge, .ob-boost { max-width: 476px; margin-inline: auto; line-height: 1.45; overflow-wrap: anywhere; }
.ob-guide { position: fixed; left: 12px; right: 12px; bottom: 12px; background: #292532; color: #fff; border-radius: 12px; padding: 12px 14px; font-size: 14px; z-index: 9975; display: flex; align-items: center; gap: 8px; cursor: pointer; }
.ob-urge { position: fixed; left: 12px; right: 12px; bottom: 12px; background: #fff3c4; color: var(--c-on-light); border-radius: 12px; padding: 12px 14px; font-size: 13px; z-index: 9975; display: flex; align-items: center; gap: 8px; font-weight: 600; cursor: pointer; }
.ob-urge { flex-wrap: wrap; }
.ob-urge span { flex: 1 1 168px; }
.ob-charge { min-height: 44px; margin-left: auto; background: var(--brand-primary); color: var(--c-on-light); border: none; border-radius: 8px; padding: 8px 12px; font-weight: 700; cursor: pointer; }
.ob-boost { position: fixed; left: 12px; right: 12px; bottom: 12px; background: var(--c-solid-success); color: #fff; border-radius: 12px; padding: 12px 14px; font-size: 14px; z-index: 9975; display: flex; align-items: center; gap: 8px; cursor: pointer; }
/* 关闭按钮：padding 把触控区撑到 ≥32×32，负 margin 抵消，不撑高浮条 */
.ob-mini { margin: -8px 0 -8px auto; padding: 8px; min-width: 44px; min-height: 44px; display: inline-flex; align-items: center; justify-content: center; line-height: 1; background: none; border: none; color: inherit; cursor: pointer; }
.ob-mini:last-child { margin-right: -8px; }
</style>
