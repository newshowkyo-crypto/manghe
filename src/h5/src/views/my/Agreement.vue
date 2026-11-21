<!-- 原版页面路径: /pages/my/agreement/index -->
<template>
  <div class="agreement-page">
    <van-nav-bar :title="title" left-arrow @click-left="$router.back()" />

    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-line skeleton"></div>
      <div class="skeleton-line short skeleton"></div>
      <div class="skeleton-block skeleton"></div>
      <div class="skeleton-block skeleton"></div>
      <div class="skeleton-block short skeleton"></div>
    </div>

    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="$t('Agreement.loading_failed')">
        <van-button type="primary" round @click="loadData">{{ $t('Agreement.reload') }}</van-button>
      </van-empty>
    </div>

    <van-empty v-else-if="!detail" :description="$t('Agreement.not_exist')" />

    <div v-else class="scroll-container">
      <div class="content-header">
        <h1 class="content-title">{{ detail.title || detail.name }}</h1>
        <div class="content-meta" v-if="detail.update_time">
          <span class="meta-item">
            <van-icon name="clock-o" size="14" />
            {{ $t('Agreement.update_time', { date: formatTime(detail.update_time) }) }}
          </span>
        </div>
      </div>
      <div class="content-body" v-html="sanitizeHtml(detail.content || detail.body || '')"></div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import originalApi from '../../utils/originalApi'
import { sanitizeHtml } from '../../utils/sanitize'

const { t } = useI18n()
const route = useRoute()
const loading = ref(true)
const error = ref(false)
const detail = ref(null)

const title = computed(() => detail.value?.title || detail.value?.name || t('Agreement.default_title'))

const formatTime = (ts) => {
  if (!ts) return ''
  const d = new Date(ts)
  if (isNaN(d.getTime())) return ts
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    const name = route.query.name
    if (!name) {
      error.value = true
      return
    }
    const res = await originalApi.get('/common/get_agreement', { params: { name } })
    detail.value = res?.data || null
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.agreement-page {
  min-height: 100vh;
  background: var(--bg-page);
  display: flex;
  flex-direction: column;
}

.skeleton-wrap { padding: 16px; }
.skeleton-line {
  height: 18px;
  margin-bottom: 10px;
  border-radius: var(--radius-xs);
}
.skeleton-line.short { width: 40%; }
.skeleton-block {
  height: 120px;
  margin-bottom: 10px;
  border-radius: var(--radius-md);
}
.skeleton-block.short { height: 60px; }

.scroll-container {
  flex: 1;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  padding: 16px;
}

.content-header {
  margin-bottom: 16px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--divider);
}
.content-title {
  font-size: var(--fs-2xl);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin: 0 0 10px;
  text-align: center;
}
.content-meta {
  display: flex;
  justify-content: center;
}
.meta-item {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
}

.content-body {
  font-size: var(--fs-sm);
  color: var(--text-regular);
  line-height: 1.8;
  word-break: break-word;
}
.content-body :deep(p) { margin: 0 0 12px; }
.content-body :deep(h1),
.content-body :deep(h2),
.content-body :deep(h3) {
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  margin: 16px 0 10px;
  color: var(--text-primary);
}
.content-body :deep(ul),
.content-body :deep(ol) {
  padding-left: 20px;
  margin: 0 0 12px;
}
.content-body :deep(li) { margin-bottom: 6px; }
.content-body :deep(img) {
  max-width: 100%;
  border-radius: var(--radius-sm);
}
</style>
