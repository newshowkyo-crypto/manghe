<template>
  <van-cell v-if="!compact" :title="$t('setup.language')" is-link icon="exchange" :value="currentLabel" @click="show = true" />
  <button v-else class="lang-compact-btn pressable" type="button" @click="show = true">
    <van-icon name="exchange" />
    <span class="lang-compact-label">{{ currentLabel }}</span>
  </button>
  <van-popup v-model:show="show" round position="bottom" :style="{ maxHeight: '70%' }">
    <van-picker
      :title="$t('locale.select_title')"
      :columns="columns"
      @confirm="onConfirm"
      @cancel="show = false"
    />
  </van-popup>
</template>

<script setup>
// U20（LOOP-U）：前台语言选择器——手动选择、刷新恢复（i18n STORAGE_KEY 契约）、RTL 同步。
// 切换走 setLocale（i18n.js）：统一处理 Vant locale 同步与 <html dir>。
// X09（LOOP-X）：compact 形态供首页悬浮入口（沿用同一 popup/picker，G-72 触达）。
const props = defineProps({ compact: { type: Boolean, default: false } })
import { ref, computed } from 'vue'
import { setLocale, getLocale, LOCALES } from '../../utils/i18n'

const show = ref(false)
const visible = LOCALES.filter((l) => !l.hidden && !l.fallbackTo)
const columns = visible.map((l) => ({ text: l.label, value: l.value }))
const currentLabel = computed(() => (visible.find((l) => l.value === getLocale()) || {}).label || getLocale())

async function onConfirm({ selectedValues }) {
  const v = selectedValues && selectedValues[0]
  show.value = false
  if (v) setLocale(v)
}
</script>

<style scoped>
/* compact 形态 = 首页右上角悬浮的语言入口：可点区域 44px 高（G-72），图标 + 文字 12px */
/* 透明底，不遮挡 Banner；文字用横幅同款的深棕色（--c-on-light） */
/* 原来写 color: inherit，暗色主题下继承到浅色文字，压在橙色横幅上看不清 */
.lang-compact-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 44px;
  padding: 0 8px;
  border: none;
  background: transparent;
  font-size: 12px;
  color: var(--c-on-light);
  white-space: nowrap;
  cursor: pointer;
}
</style>
