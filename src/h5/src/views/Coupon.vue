<template>
  <div class="coupon-page">
    <van-nav-bar :title="$t('couponPage.title')" left-arrow @click-left="$router.back()" />

    <!-- 加载骨架 -->
    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-card" v-for="i in 3" :key="i">
        <div class="skeleton-line skeleton"></div>
        <div class="skeleton-line short skeleton"></div>
      </div>
    </div>

    <!-- 错误状态 -->
    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="$t('commonPage.loading_failed')">
        <van-button type="primary" round @click="loadData">{{ $t('commonPage.reload') }}</van-button>
      </van-empty>
    </div>

    <!-- 空状态 -->
    <van-empty v-else-if="!couponList.length" :description="$t('couponPage.empty')" />

    <!-- 优惠券列表 -->
    <div v-else class="coupon-list">
      <div
        class="coupon-card"
        :class="{ 'coupon-used': coupon.status === 2, 'coupon-expired': coupon.status === 3 }"
        v-for="coupon in couponList"
        :key="coupon.id"
      >
        <div class="coupon-left">
          <div class="coupon-amount">
            <span class="currency">{{ $formatCurrency(coupon.amount || coupon.discount || 0, { divideBy100: false }) }}</span>
            <span class="unit" v-if="coupon.threshold">{{ $t('couponPage.threshold_text', { amount: $formatCurrency(coupon.threshold, { divideBy100: false }) }) }}</span>
          </div>
          <div class="coupon-name">{{ coupon.name || coupon.title || $t('couponPage.default_name') }}</div>
          <div class="coupon-time">{{ formatTime(coupon.start_time || coupon.created_at) }} ~ {{ formatTime(coupon.end_time || coupon.expire_time) }}</div>
        </div>
        <div class="coupon-right">
          <van-tag :type="couponStatusType(coupon.status)" size="medium">
            {{ couponStatusText(coupon.status) }}
          </van-tag>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import api from '../utils/api'

const { t } = useI18n()
const loading = ref(true)
const error = ref(false)
const couponList = ref([])

const formatTime = (ts) => {
  if (!ts) return ''
  const d = new Date(ts)
  if (isNaN(d.getTime())) return ts
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

const couponStatusType = (status) => {
  if (status === 1) return 'success'
  if (status === 2) return 'default'
  if (status === 3) return 'warning'
  return 'primary'
}

const couponStatusText = (status) => {
  if (status === 1) return t('couponPage.status_unused')
  if (status === 2) return t('couponPage.status_used')
  if (status === 3) return t('couponPage.status_expired')
  return t('couponPage.status_unknown')
}

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    // 原版契约：/api/member/get_my_coupon
    const res = await api.get('/member/get_my_coupon')
    const data = res.data || {}
    couponList.value = Array.isArray(data) ? data : (data.list || data.items || [])
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.coupon-page {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 20px;
}

.skeleton-wrap { padding: 12px; }
.skeleton-card {
  padding: 16px;
  margin-bottom: 12px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
}
.skeleton-line {
  height: 16px;
  margin-bottom: 8px;
  border-radius: var(--radius-xs);
}
.skeleton-line.short { width: 60%; }

.coupon-list {
  padding: 12px;
}

.coupon-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px;
  margin-bottom: 12px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}

.coupon-card.coupon-used,
.coupon-card.coupon-expired {
  opacity: 0.6;
}

.coupon-left {
  flex: 1;
}

.coupon-amount {
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin-bottom: 6px;
}

.currency {
  font-size: 24px;
  font-weight: var(--fw-bold);
  color: var(--brand-primary-text);
}

.unit {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
}

.coupon-name {
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin-bottom: 4px;
}

.coupon-time {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
}

.coupon-right {
  flex-shrink: 0;
}
</style>
