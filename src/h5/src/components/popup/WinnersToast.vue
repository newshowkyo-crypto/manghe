<template>
  <div class="wt-toast" v-if="winners.length">
    🎉 <b>{{ w.who }}</b> ganó <b>MX${{ (w.amount_mx / 100).toLocaleString('es-MX', { minimumFractionDigits: 2 }) }}</b>
    <span class="prize">{{ w.prize }}</span>
  </div>
</template>

<script>
// 滚动大奖流 toast（J25 #3）：只用真实流水（红线 C12；无数据由后端 enabled:false 隐藏）
export default {
  name: 'WinnersToast',
  props: ['cfg', 'winners'],
  data() { return { idx: 0 } },
  computed: { w() { return this.winners[this.idx % this.winners.length] } },
  mounted() { this.timer = setInterval(() => { this.idx++ }, 8000) },
  beforeUnmount() { clearInterval(this.timer) },
}
</script>

<style scoped>
.wt-toast { position: fixed; right: 12px; bottom: 88px; z-index: 9970; background: rgba(20,20,30,.92); color: #fff; font-size: 12px; padding: 10px 14px; border-radius: 999px; max-width: 78vw; }
.prize { opacity: .75; margin-left: 6px; }
</style>
