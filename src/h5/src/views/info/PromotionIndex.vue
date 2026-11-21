<template>
  <div class="promotion-index">
    <van-nav-bar :title="$t('PromotionIndex.title')" left-arrow @click-left="$router.back()" />

    <!-- 加载骨架 -->
    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-card" v-for="i in 3" :key="i">
        <div class="skeleton-img skeleton"></div>
        <div class="skeleton-line skeleton"></div>
        <div class="skeleton-line short skeleton"></div>
      </div>
    </div>

    <!-- 错误状态 -->
    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="$t('PromotionIndex.loading_failed')">
        <van-button type="primary" round @click="loadData">{{ $t('PromotionIndex.reload') }}</van-button>
      </van-empty>
    </div>

    <!-- 空状态 -->
    <van-empty v-else-if="!list.length" :description="$t('PromotionIndex.empty')" />

    <!-- 活动列表 -->
    <div v-else class="list-wrap">
      <div
        class="promo-card"
        v-for="item in list"
        :key="item.id"
      >
        <div class="promo-img-wrap">
          <img :src="item.image || item.banner || placeholder" class="promo-img" />
          <van-tag
            class="promo-status"
            :type="statusType(item.status)"
            size="small"
          >
            {{ statusText(item.status) }}
          </van-tag>
        </div>
        <div class="promo-info">
          <div class="promo-title ellipsis">{{ item.title || item.name }}</div>
          <div class="promo-time">
            <van-icon name="clock-o" size="13" />
            <span>{{ formatTime(item.start_time) }} ~ {{ formatTime(item.end_time) }}</span>
          </div>
          <div class="promo-actions">
            <van-button
              size="small"
              type="primary"
              round
              :disabled="item.status !== 1"
              @click="goDetail(item)"
            >
              {{ item.status === 1 ? $t('PromotionIndex.join_now') : $t('PromotionIndex.view_detail') }}
            </van-button>
            <van-button
              size="small"
              plain
              round
              @click="showRules(item)"
            >
              {{ $t('PromotionIndex.rules') }}
            </van-button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { showToast } from 'vant'
import { useI18n } from 'vue-i18n'
import api from '../../utils/api'

const router = useRouter()
const { t } = useI18n()
const loading = ref(true)
const error = ref(false)
const list = ref([])
const placeholder = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="400" height="200"%3E%3Crect fill="%23eee" width="400" height="200"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="16" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EImage%3C/text%3E%3C/svg%3E'

const statusType = (status) => {
  const map = { 1: 'success', 0: 'default', 2: 'default' }
  return map[status] || 'default'
}

const statusText = (status) => {
  const map = { 1: t('PromotionIndex.status_ongoing'), 0: t('PromotionIndex.status_not_started'), 2: t('PromotionIndex.status_ended') }
  return map[status] || t('PromotionIndex.status_unknown')
}

const formatTime = (ts) => {
  if (!ts) return ''
  const d = new Date(ts)
  if (isNaN(d.getTime())) return ts
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

const goDetail = (item) => {
  router.push(`/info/promotion/${item.id}`)
}

const showRules = (item) => {
  const rules = item.rules || item.rule || item.description
  if (rules) {
    showToast({ message: rules, duration: 3000, wordWrap: true })
  } else {
    router.push(`/info/promotion/${item.id}`)
  }
}

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    // 原版契约：/api/common/get_advert?type=3 返回活动列表
    const res = await api.get('/common/get_advert', { params: { type: 3 } })
    const data = res.data || {}
    list.value = data.list || data.items || data.activities || data || []
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.promotion-index {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 20px;
}

.skeleton-wrap { padding: 12px; }
.skeleton-card {
  padding: 12px;
  margin-bottom: 10px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
}
.skeleton-img {
  width: 100%;
  height: 120px;
  border-radius: var(--radius-md);
  margin-bottom: 10px;
}
.skeleton-line {
  height: 14px;
  margin-bottom: 8px;
  border-radius: var(--radius-xs);
}
.skeleton-line.short { width: 50%; }

.list-wrap { padding: 12px; }
.promo-card {
  margin-bottom: 12px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  overflow: hidden;
}
.promo-img-wrap {
  position: relative;
}
.promo-img {
  width: 100%;
  height: 160px;
  object-fit: cover;
}
.promo-status {
  position: absolute;
  top: 10px;
  right: 10px;
}
.promo-info {
  padding: 12px 16px;
}
.promo-title {
  font-size: var(--fs-md);
  font-weight: var(--fw-medium);
  color: var(--text-primary);
  margin-bottom: 6px;
}
.promo-time {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
  margin-bottom: 12px;
}
.promo-actions {
  display: flex;
  gap: 10px;
}
</style>
