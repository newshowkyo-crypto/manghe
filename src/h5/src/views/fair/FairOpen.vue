<template>
  <div class="fair-open">
    <van-nav-bar :title="$t('fo.title')" left-arrow @click-left="$router.back()">
      <template #right>
        <!-- N37：静音开关（G-76 可静音并记住；G-71 不用 emoji；G-72 可点元素 ≥44x44） -->
        <button
          class="mute-toggle"
          type="button"
          :aria-label="$t(muted ? 'fo.unmute' : 'fo.mute')"
          :aria-pressed="muted ? 'true' : 'false'"
          @click="toggleMute"
        >
          <van-icon v-if="!muted" name="volume-o" />
          <svg v-else viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path d="M3 9v6h4l5 4V5L7 9H3z" fill="currentColor" />
            <line x1="16" y1="8" x2="22" y2="16" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
            <line x1="22" y1="8" x2="16" y2="16" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          </svg>
        </button>
      </template>
    </van-nav-bar>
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
            <button type="button" class="link" @click="$router.push('/fair/verify?open_id=' + r.open_id)">{{ $t('fo.verify') }}</button>
            <button type="button" class="link" @click="share(r)"> {{ $t('fo.share') }}</button>
          </div>
        </div>
      </div>
      <div class="actions">
        <van-button type="primary" block :loading="againLoading" @click="openAgain">{{ $t('fo.again') }}</van-button>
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
  data() { return { data: null, celebrating: false, againLoading: false, muted: false } },
  async mounted() {
    // N37：静音缺省开启（G-76）——键不存在或非 '1' 都视为开启
    this.muted = localStorage.getItem('fo_muted') === '1'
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
    toggleMute() {
      // 静音写 '1'，取消静音写 '0'；切换本身不发声
      this.muted = !this.muted
      localStorage.setItem('fo_muted', this.muted ? '1' : '0')
    },
    playWinSound() {
      // N37：浏览器内置 Audio 播放程序生成的 win.wav（不再加载 howler）。
      // 一切失败静默（文件取不到、自动播放策略拒绝）：play() 的 rejection 必须接住，不报未捕获错误
      try {
        const audio = new Audio('/assets/audio/win.wav')
        const p = audio.play()
        if (p && typeof p.catch === 'function') p.catch(() => { /* 静默 */ })
      } catch (e) { /* 静默 */ }
    },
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
        // 音效（N37：内置 Audio + win.wav；静音开关在导航栏右上角，选择存 fo_muted）
        if (localStorage.getItem('fo_muted') !== '1') this.playWinSound()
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
.r-name { min-width: 0; overflow-wrap: anywhere; flex: 1; font-weight: 700; color: var(--text-primary); }
.r-val { color: var(--success); }
.r-links { margin-top: 8px; font-size: 14px; display: flex; flex-wrap: wrap; gap: 4px 14px; }
.link { font: inherit; background: none; border: none; min-height: 44px; color: var(--info); cursor: pointer; }
.actions { margin-top: 16px; padding-bottom: 24px; }
.mt { margin-top: 10px; }
/* N37 静音开关：可点元素本体 ≥44x44（G-72），图标视觉大小不变，颜色跟随导航栏文字（G-73 两主题达标） */
.mute-toggle {
  width: 44px; height: 44px; display: flex; align-items: center; justify-content: center;
  background: none; border: none; padding: 0; color: inherit; cursor: pointer; font-size: 18px;
}
</style>
