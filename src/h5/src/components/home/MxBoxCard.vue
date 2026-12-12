<template>
  <article class="mx-box-card">
    <button class="box-main pressable" type="button" @click="$emit('open', box.id)">
      <ImgFallback :src="cover" fallback-kind="box" :eager="eager" class="cover" />
      <span class="name">{{ box.name }}</span>
      <span class="price">{{ fmt(box.price_cents) }}</span>
      <span class="sticker">SPEI 24/7</span>
    </button>
    <button class="odds-link" type="button" :aria-label="$t('home.mx_view_odds') + ' · ' + box.name" @click.stop="$emit('odds', box.id)">
      <van-icon name="link-o" aria-hidden="true" /> {{ $t('home.mx_view_odds') }}
    </button>
  </article>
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
    cover() { return this.box.cover || boxCover(this.box.id) },
  },
  methods: {
    fmt(cents) { return formatMinor(this.currency || getActiveCurrency(), cents) },
  },
}
</script>

<style scoped>
.mx-box-card {
  background: var(--bg-card-solid);
  border-radius: 14px;
  box-shadow: 0 0 0 1px var(--border-color);
  display: flex;
  flex-direction: column;
}
button {
  font: inherit;
  text-align: start;
  width: 100%;
  background: none;
  color: inherit;
  border: 0;
  cursor: pointer;
}
.box-main { position: relative; border-radius: 14px 14px 0 0; padding-bottom: 8px; }
.cover { width: 100%; aspect-ratio: 1; object-fit: cover; background: var(--bg-muted); border-radius: inherit; }
.sticker {
  position: absolute;
  top: 8px;
  inset-inline-start: 8px;
  background: var(--bg-card-solid);
  color: var(--success);
  font-size: 11px;
  font-weight: 700;
  padding: 3px 6px;
  border-radius: 5px;
}
.name, .price { display: block; padding-inline: 12px; overflow-wrap: anywhere; }
.name { font-size: 15px; font-weight: 600; line-height: 1.3; margin-top: 10px; }
.price { font-size: 18px; font-weight: 700; color: var(--brand-primary-text); margin-top: 4px; letter-spacing: -.03em; }
.odds-link {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  margin-top: auto;
  padding: 5px 6px;
  min-height: 44px;
  border-top: 1px solid var(--divider);
  border-radius: 0 0 14px 14px;
  color: var(--info);
  font-size: 13px;
  font-weight: 500;
  overflow-wrap: anywhere;
}
.odds-link .van-icon { font-size: 15px; line-height: 1; flex: none; }
.odds-link:active { background: var(--bg-muted); }
@media (max-width: 360px) {
  .odds-link { font-size: 12px; gap: 3px; }
  .name, .price { padding-inline: 9px; }
}
</style>
