<template>
  <div class="mx-box-card" @click="$emit('open', box.id)">
    <div class="sticker">SPEI 24/7</div>
    <ImgFallback :src="box.cover || ''" :label="box.name" fallback-kind="box" class="cover" />
    <div class="info">
      <div class="name">{{ box.name }}</div>
      <div class="price">{{ fmt(box.price_cents) }}</div>
      <div class="odds-link" @click.stop="$emit('odds', box.id)"><van-icon name="link-o" /> {{ $t('home.mx_view_odds') }}</div>
    </div>
  </div>
</template>

<script>
import { formatMinor, getActiveCurrency } from '../../utils/money' // F02
// MX 盒卡片（任务卡 K01 / M19#8 角标）：SPEI 24/7 贴纸常驻 + 公示页链接
import ImgFallback from '../common/ImgFallback.vue'

export default {
  name: 'MxBoxCard',
  components: { ImgFallback },
  props: ['box', 'currency'], // F02：fair/list 每盒币种透传
  emits: ['open', 'odds'],
  computed: {
    placeholder() {
      return 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="150" height="150"%3E%3Crect fill="%23eee" width="150" height="150"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="14" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3ECaja%3C/text%3E%3C/svg%3E'
    },
  },
  methods: {
    fmt(cents) { return formatMinor(this.currency || getActiveCurrency(), cents) },
  },
}
</script>

<style scoped>
.mx-box-card { background: var(--bg-card-solid); border-radius: 12px; overflow: hidden; box-shadow: var(--shadow-card); position: relative; }
.sticker { position: absolute; top: 8px; left: 8px; z-index: 2; background: var(--c-solid-success); color: #fff; font-size: 10px; font-weight: 800; padding: 3px 7px; border-radius: 999px; letter-spacing: .5px; }
.cover { width: 100%; aspect-ratio: 1; object-fit: cover; }
.info { padding: 8px 12px 10px; }
.name { font-size: var(--fs-sm); font-weight: var(--fw-medium); color: var(--text-primary); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.price { font-size: var(--fs-md); font-weight: var(--fw-bold); color: var(--brand-primary-text); margin-top: 2px; }
.odds-link { font-size: 11px; color: var(--info); margin-top: 4px; cursor: pointer; min-height: 44px; display: flex; align-items: center; }
</style>
