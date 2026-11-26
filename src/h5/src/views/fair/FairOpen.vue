<template>
  <div class="fair-open">
    <van-nav-bar :title="$t('fo.title')" left-arrow @click-left="$router.back()" />
    <canvas id="fo-confetti" v-if="celebrating" class="confetti-canvas"></canvas>
    <div class="content" v-if="data">
      <div class="spent-line">{{ $t('fo.spent') }}: {{ fmt(data.spent) }}</div>
      <div class="results">
        <div v-for="(r, i) in data.results" :key="r.open_id" class="result-card" :class="{ top: i === 0 }">
          <div class="r-head">
            <span class="r-name">{{ r.goods_name }}</span>
            <van-tag v-if="r.guaranteed" type="warning">GARANTÍA</van-tag>
            <b class="r-val">{{ fmt(r.value_cents) }}</b>
          </div>
          <div class="r-links">
            <span class="link" @click="$router.push('/fair/verify?open_id=' + r.open_id)">{{ $t('fo.verify') }}</span>
            <span class="link" @click="share(r)"> {{ $t('fo.share') }}</span>
          </div>
        </div>
      </div>
      <div class="actions">
        <van-button type="danger" block :loading="againLoading" @click="openAgain">{{ $t('fo.again') }}</van-button>
        <van-button plain block class="mt" to="/pay/mx">{{ $t('fo.recharge') }}</van-button>
      </div>
    </div>
    <van-empty v-else :description="$t('common.no_data')" />
  </div>
</template>

<script>
// MX 开盒结果页（任务卡 K02 / M18 特效）：confetti + 音效（静音记忆）+ 分享 + 逐项复算链接
import api, { userFacingMsg } from '../../utils/api'
import { showToast } from 'vant'
import { fmtMinor } from '../../utils/money' // L01：补 F02 漏导入

export default {
  name: 'FairOpenPage',
  data() { return { data: null, celebrating: false, againLoading: false } },
  async mounted() {
    try {
      const raw = sessionStorage.getItem('mx_open_result')
      if (!raw) return
      this.data = JSON.parse(raw)
      sessionStorage.removeItem('mx_open_result')
      this.celebrate()
    } catch (e) { /* ignore */ }
  },
  methods: {
    fmt(cents) { return fmtMinor(cents) },
    celebrate() {
      try {
        // 开盒彩带：public/static/vendor/confetti-js.js 实为 canvas-confetti（加载后挂 window.confetti），
        // 原先调用的 ConfettiGenerator 在该库里不存在（判断恒为假，彩带从未出现）。
        // 画布先挂进文档，脚本到位后再按 id 取它渲染；与 OnboardingHost.confetti 同一写法
        const canvas = document.createElement('canvas')
        canvas.id = 'fo-confetti-canvas'
        canvas.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:9993'
        document.body.appendChild(canvas)
        const s = document.createElement('script')
        s.src = '/static/vendor/confetti-js.js'
        s.onload = () => {
          try {
            const fire = window.confetti && window.confetti.create && window.confetti.create(document.getElementById('fo-confetti-canvas'), { resize: true })
            if (fire) {
              fire({ particleCount: 90, spread: 70, origin: { y: 0.6 } })
              fire({ particleCount: 60, angle: 60, spread: 55, origin: { x: 0, y: 0.7 } })
              fire({ particleCount: 60, angle: 120, spread: 55, origin: { x: 1, y: 0.7 } })
              setTimeout(() => fire.reset(), 3500)
            }
          } catch (e) { /* ignore */ }
        }
        s.onerror = () => canvas.remove() // 脚本加载失败：静默，撤掉刚挂的画布
        document.head.appendChild(s)
        // 音效（howler，静音记忆）
        if (localStorage.getItem('fo_muted') !== '1') {
          const h = document.createElement('script')
          h.src = '/static/vendor/howler.min.js'
          h.onload = () => {
            try {
              if (window.Howl) {
                const sound = new window.Howl({ src: ['/assets/win-fanfare.mp3'], volume: 0.5 })
                sound.play()
              }
            } catch (e) { /* 音频文件缺失静默 */ }
          }
          document.head.appendChild(h)
        }
      } catch (e) { /* ignore */ }
    },
    async share(r) {
      const text = `¡Gané ${this.fmt(r.value_cents)} en ${this.data.box_name || 'Caja Misteriosa MX'}! 🎉`
      try {
        if (navigator.clipboard) await navigator.clipboard.writeText(text)
        showToast(this.$t('common.copy_success'))
      } catch (e) { showToast(text) }
    },
    async openAgain() {
      // 再次开盒：同参数重开（client_seed 新随机）
      this.againLoading = true
      try {
        const seed = 'fo-' + Math.random().toString(36).slice(2, 10)
        const r = await api.post('/fair/open', { box_id: this.data.box_id, client_seed: seed, count: this.data.results.length })
        if (r.code === 200) {
          sessionStorage.setItem('mx_open_result', JSON.stringify({ ...r.data, box_name: this.data.box_name }))
          this.$router.go(0)
        } else {
          showToast(userFacingMsg(r.msg, 'common.operation_fail'))
          this.againLoading = false
        }
      } catch (e) { this.againLoading = false }
    },
  },
}
</script>

<style scoped>
.fair-open { min-height: 100vh; background: var(--bg-subtle); }
.confetti-canvas { position: fixed; inset: 0; pointer-events: none; z-index: 9996; }
.content { padding: 12px; }
.spent-line { text-align: center; color: var(--text-secondary); font-size: 13px; margin-bottom: 10px; }
.results { display: grid; gap: 10px; }
.result-card { background: var(--bg-card-solid); border-radius: 12px; padding: 14px; box-shadow: var(--shadow-card); }
.result-card.top { border: 1px solid #f59e0b; }
.r-head { display: flex; align-items: center; gap: 8px; }
.r-name { flex: 1; font-weight: 700; color: var(--text-primary); }
.r-val { color: var(--success); }
.r-links { margin-top: 8px; font-size: 12px; display: flex; gap: 14px; }
.link { color: var(--info); cursor: pointer; }
.actions { margin-top: 16px; padding-bottom: 24px; }
.mt { margin-top: 10px; }
</style>
