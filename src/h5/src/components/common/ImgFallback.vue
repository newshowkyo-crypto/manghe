<template>
  <img
    v-if="!failed && currentSrc"
    :src="currentSrc"
    :alt="alt || ''"
    :class="$attrs.class"
    :style="$attrs.style"
    loading="lazy"
    @error="onError"
  />
  <div v-else class="img-fallback" :style="fallbackStyle">
    <span class="ifb-icon">🎁</span>
    <span v-if="label" class="ifb-label">{{ label }}</span>
  </div>
</template>

<script>
// 破图兜底（任务卡 C03）：src → 品类 SVG → 品牌色块+品名，两级降级，全站零破图
export default {
  name: 'ImgFallback',
  inheritAttrs: false,
  props: {
    src: { type: String, default: '' },
    alt: { type: String, default: '' },
    label: { type: String, default: '' },
    fallbackKind: { type: String, default: 'box' }, // box|digital|tech|big|cultural|cash
  },
  data() { return { failed: false, triedCat: false } },
  computed: {
    currentSrc() { return this.src || '' },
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
    src() { this.failed = false; this.triedCat = false },
  },
  methods: {
    onError() {
      if (!this.triedCat) {
        this.triedCat = true
        this.currentSrc = `/assets/mx/cat/${this.fallbackKind}.svg`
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
.ifb-label { font-size: 11px; font-weight: 700; text-align: center; padding: 0 6px; }
</style>
