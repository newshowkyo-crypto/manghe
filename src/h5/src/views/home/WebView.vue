<!-- 原版页面路径: /pages/home/webView/index -->
<template>
  <div class="web-view">
    <van-nav-bar :title="title" left-arrow @click-left="$router.back()" />

    <div v-if="loading" class="loading-wrap">
      <van-loading size="24" color="var(--brand-primary-text)">{{ $t('WebView.loading') }}</van-loading>
    </div>

    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="$t('WebView.loading_failed')">
        <van-button type="primary" round @click="loadUrl">{{ $t('WebView.reload') }}</van-button>
      </van-empty>
    </div>

    <div v-else-if="!url" class="empty-wrap">
      <van-empty :description="$t('WebView.invalid_url')" />
    </div>

    <iframe
      v-else
      ref="iframeRef"
      :src="url"
      class="web-iframe"
      frameborder="0"
      allowfullscreen
      @load="onIframeLoad"
      @error="onIframeError"
    ></iframe>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import originalApi from '../../utils/originalApi'

const route = useRoute()
const { t } = useI18n()
const loading = ref(true)
const error = ref(false)
const url = ref('')
const iframeRef = ref(null)

const title = computed(() => route.query.title || t('WebView.default_title'))

const onIframeLoad = () => {
  loading.value = false
  error.value = false
}

const onIframeError = () => {
  loading.value = false
  error.value = true
}

const loadUrl = () => {
  loading.value = true
  error.value = false
  url.value = route.query.url || ''
  if (!url.value) {
    loading.value = false
  }
}

onMounted(() => {
  loadUrl()
})
</script>

<style scoped>
.web-view {
  min-height: 100vh;
  background: var(--bg-page);
  display: flex;
  flex-direction: column;
}

.loading-wrap,
.error-wrap,
.empty-wrap {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 40px;
}

.web-iframe {
  flex: 1;
  width: 100%;
  height: calc(100vh - 46px);
  border: none;
}
</style>
