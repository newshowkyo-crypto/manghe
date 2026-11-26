<!-- 原版页面路径: /pages/my/complaint/detail -->
<template>
  <div class="complaint-detail">
    <van-nav-bar :title="$t('complaint.detail_title')" left-arrow @click-left="$router.back()" />

    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-card">
        <div class="skeleton-line skeleton"></div>
        <div class="skeleton-line short skeleton"></div>
      </div>
      <div class="skeleton-card">
        <div class="skeleton-block skeleton"></div>
      </div>
    </div>

    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="$t('balanceIndex.loading_failed')">
        <van-button type="primary" round @click="loadData">{{ $t('addressIndex.reload') }}</van-button>
      </van-empty>
    </div>

    <van-empty v-else-if="!detail" :description="$t('complaint.not_found')" />

    <div v-else class="detail-content">
      <!-- 状态卡片 -->
      <div class="status-card">
        <div class="status-icon">
          <van-icon :name="statusIcon" size="40" :color="statusColor" />
        </div>
        <div class="status-text">{{ statusText }}</div>
      </div>

      <!-- 基本信息 -->
      <div class="info-card">
        <div class="info-row">
          <span class="info-label">{{ $t('complaint.detail_order_label') }}</span>
          <span class="info-value">{{ detail.order_no }}</span>
        </div>
        <div class="info-row">
          <span class="info-label">{{ $t('complaint.detail_type_label') }}</span>
          <span class="info-value">{{ detail.type_name || detail.type }}</span>
        </div>
        <div class="info-row">
          <span class="info-label">{{ $t('complaint.detail_amount_label') }}</span>
          <span class="info-value">{{ $formatCurrency(detail.amount, { divideBy100: false }) }}</span>
        </div>
        <div class="info-row">
          <span class="info-label">{{ $t('complaint.detail_create_time_label') }}</span>
          <span class="info-value">{{ formatTime(detail.create_time) }}</span>
        </div>
      </div>

      <!-- 投诉原因 -->
      <div class="info-card">
        <div class="card-title">{{ $t('complaint.detail_reason_label') }}</div>
        <div class="card-content">{{ detail.reason }}</div>
      </div>

      <!-- 问题描述 -->
      <div class="info-card" v-if="detail.description">
        <div class="card-title">{{ $t('complaint.detail_description_label') }}</div>
        <div class="card-content">{{ detail.description }}</div>
      </div>

      <!-- 图片证据 -->
      <div class="info-card" v-if="detail.images && detail.images.length">
        <div class="card-title">{{ $t('complaint.detail_images_label') }}</div>
        <div class="image-grid">
          <img
            v-for="(img, idx) in detail.images"
            :key="idx"
            :src="img"
            class="evidence-img"
            @click="previewImage(detail.images, idx)"
          />
        </div>
      </div>

      <!-- 平台回复 -->
      <div class="info-card" v-if="detail.reply">
        <div class="card-title">{{ $t('complaint.detail_reply_label') }}</div>
        <div class="card-content reply-content">{{ detail.reply }}</div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { showImagePreview } from 'vant'
import originalApi from '../../../utils/originalApi'

const { t } = useI18n()

const route = useRoute()
const loading = ref(true)
const error = ref(false)
const detail = ref(null)

const statusIcon = computed(() => {
  const map = { 0: 'clock-o', 1: 'warning-o', 2: 'checked', 3: 'cross' }
  return map[detail.value?.status] || 'description'
})
const statusColor = computed(() => {
  const map = { 0: 'var(--warning)', 1: 'var(--danger)', 2: 'var(--success)', 3: 'var(--text-secondary)' }
  return map[detail.value?.status] || 'var(--text-placeholder)'
})
const statusText = computed(() => {
  const map = { 0: t('complaint.status_pending'), 1: t('complaint.status_processing'), 2: t('complaint.status_completed'), 3: t('complaint.status_rejected') }
  return map[detail.value?.status] || t('complaint.status_unknown')
})

const formatTime = (ts) => {
  if (!ts) return ''
  const d = new Date(ts)
  if (isNaN(d.getTime())) return ts
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const previewImage = (images, index) => {
  showImagePreview({ images, startPosition: index })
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
    const res = await originalApi.get('/complaint_api/detail', { params: { id } })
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
.complaint-detail {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 20px;
}

.skeleton-wrap { padding: 12px; }
.skeleton-card {
  padding: 16px;
  margin-bottom: 10px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
}
.skeleton-line {
  height: 14px;
  margin-bottom: 8px;
  border-radius: var(--radius-xs);
}
.skeleton-line.short { width: 50%; }
.skeleton-block {
  height: 80px;
  border-radius: var(--radius-md);
}

.detail-content { padding: 12px; }

.status-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 24px;
  margin-bottom: 12px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.status-text {
  margin-top: 8px;
  font-size: var(--fs-md);
  font-weight: var(--fw-medium);
  color: var(--text-primary);
}

.info-card {
  padding: 14px 16px;
  margin-bottom: 10px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.info-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  padding: 8px 0;
  border-bottom: 1px solid var(--divider);
}
.info-row:last-child { border-bottom: none; }
.info-label {
  font-size: var(--fs-sm);
  color: var(--text-placeholder);
  flex-shrink: 0;
  margin-right: 12px;
}
.info-value {
  font-size: var(--fs-sm);
  color: var(--text-primary);
  text-align: right;
  word-break: break-all;
}

.card-title {
  font-size: var(--fs-sm);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin-bottom: 8px;
}
.card-content {
  font-size: var(--fs-sm);
  color: var(--text-regular);
  line-height: 1.6;
}
.reply-content {
  background: var(--bg-muted);
  padding: 10px;
  border-radius: var(--radius-sm);
}

.image-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}
.evidence-img {
  width: 100%;
  aspect-ratio: 1;
  object-fit: cover;
  border-radius: var(--radius-sm);
}
</style>
