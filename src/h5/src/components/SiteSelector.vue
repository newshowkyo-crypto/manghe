<template>
  <van-action-sheet
    v-model:show="show"
    :title="$t('site.select_title')"
    :actions="siteActions"
    @select="onSelect"
    :cancel-text="$t('locale.cancel_text')"
  />
</template>

<script setup>
import { ref, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { getAllSites, setCurrentSite, getCurrentSiteId } from '../utils/sites'
import { getCurrentSite, initSite } from '../utils/sites'

const { t } = useI18n()
const show = ref(false)

const sites = getAllSites()
const currentSiteId = ref(getCurrentSiteId())

const siteActions = computed(() => {
  return sites.map(site => ({
    name: site.name,
    value: site.id,
    active: site.id === currentSiteId.value,
  }))
})

function onSelect(action) {
  if (action.value === currentSiteId.value) {
    show.value = false
    return
  }

  if (setCurrentSite(action.value)) {
    currentSiteId.value = action.value
    // 重新初始化站点
    initSite()
    // 刷新页面以应用新站点配置
    window.location.reload()
  }
  show.value = false
}

function open() {
  show.value = true
}

defineExpose({ open })
</script>
