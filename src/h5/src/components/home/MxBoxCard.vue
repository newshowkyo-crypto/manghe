<template>
  <div class="mx-box-card pressable" @click="$emit('open', box.id)">
    <div class="sticker">SPEI 24/7</div>
    <!-- 封面：接口 cover 为空时按盒 id 用本地专属封面；名称只在下方信息区出现一次 -->
    <!-- 破图时由 ImgFallback 降级（品类图 → 色块）；不传 label，避免名称重复 -->
    <ImgFallback :src="cover" fallback-kind="box" :eager="eager" class="cover" />
    <div class="info">
      <div class="name">{{ box.name }}</div>
      <div class="price">{{ fmt(box.price_cents) }}</div>
      <div class="odds-link" @click.stop="$emit('odds', box.id)"><van-icon name="link-o" /> {{ $t('home.mx_view_odds') }}</div>
    </div>
  </div>
</template>

<script>
import { formatMinor, getActiveCurrency } from '../../utils/money' // F02
import { boxCover } from '../../utils/mx-assets'
// MX 盒卡片（任务卡 K01 / M19#8 角标）：SPEI 24/7 贴纸常驻 + 公示页链接
import ImgFallback from '../common/ImgFallback.vue'

export default {
  name: 'MxBoxCard',
  components: { ImgFallback },
  props: {
    box: { type: Object, default: () => ({}) }, // F02：fair/list 每盒数据透传
    currency: { type: String, default: '' }, // F02：fair/list 每盒币种透传
    // 首屏内的卡片：封面不等懒加载（eager），首屏外保持 lazy
    eager: { type: Boolean, default: false },
  },
  emits: ['open', 'odds'],
  computed: {
    placeholder() {
      return 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="150" height="150"%3E%3Crect fill="%23eee" width="150" height="150"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="14" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3ECaja%3C/text%3E%3C/svg%3E'
    },
    // 封面：接口 cover 非空时优先；为空时按盒 id 取 /assets/mx/box/{id}.svg（纯前端静态映射，C13）
    cover() { return this.box.cover || boxCover(this.box.id) },
  },
  methods: {
    fmt(cents) { return formatMinor(this.currency || getActiveCurrency(), cents) },
  },
}
</script>

<style scoped>
.mx-box-card { background: var(--bg-card-solid); border-radius: 12px; overflow: hidden; box-shadow: var(--shadow-card); position: relative; }
.sticker { position: absolute; top: 8px; inset-inline-start: 8px; z-index: 2; background: var(--c-solid-success); color: #fff; font-size: 11px; font-weight: 800; padding: 3px 7px; border-radius: 999px; letter-spacing: .5px; }
.cover { width: 100%; aspect-ratio: 1; object-fit: cover; background: var(--bg-muted); }
.info { padding: 8px 12px 10px; }
.name { font-size: var(--fs-sm); font-weight: var(--fw-medium); color: var(--text-primary); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.price { font-size: var(--fs-md); font-weight: var(--fw-bold); color: var(--brand-primary-text); margin-top: 2px; }
.odds-link { gap: 4px; font-size: 11px; color: var(--info); margin-top: 4px; cursor: pointer; min-height: 44px; display: flex; align-items: center; }
/* 图标显式给字号与行高：不随外层行高变化，避免渲染成被裁切的字形 */
.odds-link .van-icon { font-size: 12px; line-height: 1; flex: none; }
</style>
