<template>
  <img
    v-if="!failed && currentSrc"
    :src="currentSrc"
    :alt="alt || ''"
    :class="$attrs.class"
    :style="$attrs.style"
    :loading="eager ? 'eager' : 'lazy'"
    :fetchpriority="eager ? 'high' : undefined"
    decoding="async"
    @error="onError"
  />
  <div v-else class="img-fallback" :class="$attrs.class" :style="[fallbackStyle, $attrs.style]" :role="alt ? 'img' : undefined" :aria-label="alt || undefined">
    <van-icon name="gift-o" class="ifb-icon" />
    <span v-if="label" class="ifb-label">{{ label }}</span>
  </div>
</template>

<script>
// 破图兜底（任务卡 C03）：src → 品类 SVG → 品牌色块（+品名），两级降级，全站零破图
export default {
  name: 'ImgFallback',
  inheritAttrs: false,
  props: {
    src: { type: String, default: '' },
    alt: { type: String, default: '' },
    label: { type: String, default: '' },
    fallbackKind: { type: String, default: 'box' }, // box|digital|tech|big|cultural|cash
    // 首屏可见的主图用 eager：不等浏览器的懒加载（否则 LCP 候选被推迟）
    eager: { type: Boolean, default: false },
  },
  // catSrc：第一级降级（品类图）的地址。此前是直接给只读 computed currentSrc 赋值，
  // Vue 只告警不生效 → 破图后品类图从未显示过；改存 data 才能真正换图
  data() { return { failed: false, triedCat: false, catSrc: '' } },
  computed: {
    currentSrc() { return this.catSrc || this.src || '' },
    fallbackStyle() {
      const colors = { box: '#7c3aed', digital: '#0ea5e9', tech: '#7c3aed', big: '#f59e0b', cultural: '#16a34a', cash: '#16a34a' }
      return {
        background: `linear-gradient(160deg, ${colors[this.fallbackKind] || '#7c3aed'}, #1e1b4b)`,
        aspectRatio: '1',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '4px',
        width: '100%',
      }
    },
  },
  watch: {
    src() { this.failed = false; this.triedCat = false; this.catSrc = '' },
  },
  methods: {
    onError() {
      const cat = `/assets/mx/cat/${this.fallbackKind}.svg`
      if (!this.triedCat && cat !== this.currentSrc) {
        this.triedCat = true
        this.catSrc = cat
      } else {
        this.failed = true
      }
    },
  },
}
</script>

<style scoped>
.img-fallback { color: #fff; overflow: hidden; }
.ifb-icon { font-size: 28px; }
.ifb-label { font-size: 13px; font-weight: 700; line-height: 1.4; overflow-wrap: anywhere; text-align: center; padding: 0 6px; }
</style>
