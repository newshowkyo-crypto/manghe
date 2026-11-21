<!-- 原版页面路径: /pages/home/newsContent/index -->
<template>
  <div class="news-content">
    <van-nav-bar :title="title" left-arrow @click-left="$router.back()" />

    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-line skeleton"></div>
      <div class="skeleton-line short skeleton"></div>
      <div class="skeleton-block skeleton"></div>
      <div class="skeleton-block skeleton"></div>
      <div class="skeleton-block short skeleton"></div>
    </div>

    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="$t('NewsContent.loading_failed')">
        <van-button type="primary" round @click="loadData">{{ $t('NewsContent.reload') }}</van-button>
      </van-empty>
    </div>

    <van-empty v-else-if="!detail" :description="$t('NewsContent.not_exist')" />

    <div v-else class="article-container">
      <div class="article-header">
        <h1 class="article-title">{{ detail.title }}</h1>
        <div class="article-meta">
          <span class="meta-item" v-if="detail.author">
            <van-icon name="user-o" size="14" />
            {{ detail.author }}
          </span>
          <span class="meta-item" v-if="detail.create_time">
            <van-icon name="clock-o" size="14" />
            {{ formatTime(detail.create_time) }}
          </span>
        </div>
      </div>
      <div class="article-body" v-html="sanitizeHtml(detail.content || detail.body || '')"></div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import originalApi from '../../utils/originalApi'
import { sanitizeHtml } from '../../utils/sanitize'

const route = useRoute()
const { t } = useI18n()
const loading = ref(true)
const error = ref(false)
const detail = ref(null)

const title = computed(() => detail.value?.title || t('NewsContent.default_title'))

const formatTime = (ts) => {
  if (!ts) return ''
  const d = new Date(ts)
  if (isNaN(d.getTime())) return ts
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    const id = route.query.id
    if (!id) {
      error.value = true
      return
    }
    const res = await originalApi.get('/common/get_news', { params: { id } })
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
.news-content {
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

.article-container {
  flex: 1;
  padding: 16px;
}

.article-header {
  margin-bottom: 16px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--divider);
}
.article-title {
  font-size: var(--fs-2xl);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin: 0 0 10px;
  line-height: 1.4;
}
.article-meta {
  display: flex;
  gap: 16px;
}
.meta-item {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
}

.article-body {
  font-size: var(--fs-sm);
  color: var(--text-regular);
  line-height: 1.8;
  word-break: break-word;
}
.article-body :deep(p) { margin: 0 0 12px; }
.article-body :deep(img) {
  max-width: 100%;
  border-radius: var(--radius-sm);
}
</style>
