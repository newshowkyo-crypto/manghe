<template>
  <van-action-sheet
    v-model:show="show"
    :title="$t('locale.select_title')"
    :actions="localeActions"
    @select="onSelect"
    :cancel-text="$t('locale.cancel_text')"
  />
</template>

<script setup>
import { ref, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { LOCALES, setLocale, getLocale } from '../utils/i18n'
import { getSiteLocales } from '../utils/sites'

const { t } = useI18n()
const show = ref(false)

const siteLocales = getSiteLocales()
const currentLocale = ref(getLocale())

const localeActions = computed(() => {
  // 只显示当前站点支持的语言
  return LOCALES
    .filter(l => siteLocales.includes(l.value))
    .map(locale => ({
      name: locale.label,
      value: locale.value,
      active: locale.value === currentLocale.value,
    }))
})

function onSelect(action) {
  if (action.value === currentLocale.value) {
    show.value = false
    return
  }

  setLocale(action.value)
  currentLocale.value = action.value
  show.value = false
  
  // 语言切换后刷新页面
  window.location.reload()
}

function open() {
  show.value = true
}

defineExpose({ open })
</script>
