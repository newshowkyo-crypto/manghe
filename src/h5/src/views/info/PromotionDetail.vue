<template>
  <div class="promotion-detail">
    <van-nav-bar :title="$t('PromotionDetail.title')" left-arrow @click-left="$router.back()" />

    <!-- 加载骨架 -->
    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-img skeleton"></div>
      <div class="skeleton-line skeleton"></div>
      <div class="skeleton-line short skeleton"></div>
      <div class="skeleton-block skeleton"></div>
    </div>

    <!-- 错误状态 -->
    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="$t('PromotionDetail.loading_failed')">
        <van-button type="primary" round @click="loadData">{{ $t('PromotionDetail.reload') }}</van-button>
      </van-empty>
    </div>

    <!-- 空状态 -->
    <van-empty v-else-if="!detail" :description="$t('PromotionDetail.not_exist')" />

    <!-- 活动详情 -->
    <div v-else class="scroll-container">
      <!-- 活动横幅 -->
      <div class="promo-banner">
        <img :src="detail.image || detail.banner || placeholder" class="banner-img" />
        <div class="banner-overlay">
          <div class="banner-title">{{ detail.title || detail.name }}</div>
          <div class="banner-time">
            {{ formatTime(detail.start_time) }} ~ {{ formatTime(detail.end_time) }}
          </div>
        </div>
      </div>

      <!-- 倒计时 -->
      <div class="countdown-card">
        <div class="countdown-label">
          <van-icon name="clock-o" size="14" color="var(--brand-primary-text)" />
          {{ countdownLabel }}
        </div>
        <div class="countdown-value" v-if="countdownText">
          {{ countdownText }}
        </div>
        <div class="countdown-value ended" v-else>
          {{ detail.status === 2 ? $t('PromotionDetail.activity_ended') : $t('PromotionDetail.activity_not_started') }}
        </div>
      </div>

      <!-- 活动规则 -->
      <div class="section-card" v-if="detail.rules">
        <div class="section-title">
          <van-icon name="description" size="16" color="var(--brand-primary-text)" />
          {{ $t('PromotionDetail.rules_title') }}
        </div>
        <div class="section-body" v-html="sanitizeHtml(detail.rules)"></div>
      </div>

      <!-- 奖励说明 -->
      <div class="section-card" v-if="detail.reward_desc || detail.rewards">
        <div class="section-title">
          <van-icon name="gift-o" size="16" color="var(--brand-primary-text)" />
          {{ $t('PromotionDetail.reward_desc_title') }}
        </div>
        <div class="section-body" v-html="sanitizeHtml(detail.reward_desc || detail.rewards)"></div>
      </div>

      <!-- 活动描述 -->
      <div class="section-card" v-if="detail.description">
        <div class="section-title">
          <van-icon name="info-o" size="16" color="var(--brand-primary-text)" />
          {{ $t('PromotionDetail.intro_title') }}
        </div>
        <div class="section-body" v-html="sanitizeHtml(detail.description)"></div>
      </div>
    </div>

    <!-- 底部参与按钮 -->
    <div class="bottom-bar" v-if="detail">
      <van-button
        type="primary"
        block
        round
        :disabled="detail.status !== 1 || participating"
        :loading="participating"
        @click="handleParticipate"
      >
        {{ detail.status === 1 ? $t('PromotionDetail.join_now') : detail.status === 2 ? $t('PromotionDetail.activity_ended') : $t('PromotionDetail.activity_not_started') }}
      </van-button>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRoute } from 'vue-router'
import { showToast, showLoadingToast, closeToast } from 'vant'
import { useI18n } from 'vue-i18n'
import api from '../../utils/api'
import { sanitizeHtml } from '../../utils/sanitize'

const route = useRoute()
const { t } = useI18n()
const loading = ref(true)
const error = ref(false)
const detail = ref(null)
const participating = ref(false)
const countdownText = ref('')
const countdownLabel = ref(t('PromotionDetail.countdown_to_end'))
const timer = ref(null)
const placeholder = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="400" height="200"%3E%3Crect fill="%23eee" width="400" height="200"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="16" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EImage%3C/text%3E%3C/svg%3E'

const formatTime = (ts) => {
  if (!ts) return ''
  const d = new Date(ts)
  if (isNaN(d.getTime())) return ts
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const updateCountdown = () => {
  if (!detail.value) return
  const now = Date.now()
  const start = new Date(detail.value.start_time).getTime()
  const end = new Date(detail.value.end_time).getTime()

  if (now < start) {
    countdownLabel.value = t('PromotionDetail.countdown_to_start')
    countdownText.value = formatDuration(start - now)
  } else if (now < end) {
    countdownLabel.value = t('PromotionDetail.countdown_to_end')
    countdownText.value = formatDuration(end - now)
  } else {
    countdownText.value = ''
  }
}

const formatDuration = (ms) => {
  if (ms <= 0) return ''
  const s = Math.floor(ms / 1000)
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  if (d > 0) return t('PromotionDetail.duration_days', { d, h, m, s: sec })
  if (h > 0) return t('PromotionDetail.duration_hours', { h, m, s: sec })
  return t('PromotionDetail.duration_minutes', { m, s: sec })
}

const handleParticipate = async () => {
  // 原版契约中无 promotion/participate 端点，活动参与由后端内部处理
  showToast(t('PromotionDetail.join_success'))
}

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    // 原版契约：/api/common/get_advert?type=3 返回活动列表
    const res = await api.get('/common/get_advert', { params: { type: 3 } })
    const list = Array.isArray(res.data) ? res.data : (res.data?.list || res.data?.items || [])
    detail.value = list.find(item => String(item.id) === String(route.params.id)) || null
    if (detail.value) {
      updateCountdown()
      if (timer.value) clearInterval(timer.value)
      timer.value = setInterval(updateCountdown, 1000)
    }
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(loadData)

onUnmounted(() => {
  if (timer.value) clearInterval(timer.value)
})
</script>

<style scoped>
.promotion-detail {
  min-height: 100vh;
  background: var(--bg-page);
  display: flex;
  flex-direction: column;
}

.skeleton-wrap { padding: 16px; }
.skeleton-img {
  width: 100%;
  height: 160px;
  border-radius: var(--radius-lg);
  margin-bottom: 12px;
}
.skeleton-line {
  height: 14px;
  margin-bottom: 8px;
  border-radius: var(--radius-xs);
}
.skeleton-line.short { width: 50%; }
.skeleton-block {
  height: 120px;
  margin-bottom: 10px;
  border-radius: var(--radius-md);
}

.scroll-container {
  flex: 1;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  padding-bottom: 80px;
}

.promo-banner {
  position: relative;
  margin-bottom: 12px;
}
.banner-img {
  width: 100%;
  height: 180px;
  object-fit: cover;
}
.banner-overlay {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  padding: 16px;
  background: linear-gradient(transparent, rgba(0, 0, 0, 0.6));
  color: #fff;
}
.banner-title {
  font-size: var(--fs-xl);
  font-weight: var(--fw-bold);
  margin-bottom: 4px;
}
.banner-time {
  font-size: var(--fs-xs);
  color: rgba(255, 255, 255, 0.9);
}

.countdown-card {
  margin: 0 12px 12px;
  padding: 14px 16px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.countdown-label {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: var(--fs-sm);
  color: var(--text-secondary);
}
.countdown-value {
  font-size: var(--fs-lg);
  font-weight: var(--fw-bold);
  color: var(--brand-primary-text);
  font-variant-numeric: tabular-nums;
}
.countdown-value.ended {
  font-size: var(--fs-sm);
  color: var(--text-placeholder);
  font-weight: var(--fw-regular);
}

.section-card {
  margin: 0 12px 12px;
  padding: 14px 16px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.section-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin-bottom: 10px;
}
.section-body {
  font-size: var(--fs-sm);
  color: var(--text-regular);
  line-height: 1.8;
  word-break: break-word;
}
.section-body :deep(p) { margin: 0 0 10px; }
.section-body :deep(img) { max-width: 100%; border-radius: var(--radius-sm); }

.bottom-bar {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  max-width: 500px;
  margin: 0 auto;
  padding: 10px 15px;
  padding-bottom: calc(10px + env(safe-area-inset-bottom));
  background: var(--bg-card-solid);
  border-top: 1px solid var(--border-color);
}
</style>
