<!-- 原版页面路径: /pages/my/orderDetails/index -->
<template>
  <div class="order-details">
    <van-nav-bar :title="$t('orderDetails.title')" left-arrow @click-left="$router.back()" />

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

    <van-empty v-else-if="!detail" :description="$t('rechargeDetail.order_not_exist')" />

    <div v-else class="detail-content">
      <!-- 物流信息 -->
      <div class="logistics-card" v-if="detail.express">
        <div class="logistics-header">
          <van-icon name="logistics" size="20" color="var(--brand-primary-text)" />
          <span class="logistics-title">{{ $t('orderDetails.express_dynamics') }}</span>
        </div>
        <div class="logistics-status">{{ detail.express.status_text || $t('orderDetails.status_in_transit') }}</div>
        <div class="logistics-time">{{ detail.express.time }}</div>
      </div>

      <!-- 收货地址 -->
      <div class="address-card" v-if="detail.address">
        <van-icon name="location-o" size="20" color="var(--brand-primary-text)" />
        <div class="address-info">
          <div class="address-user">
            {{ detail.address.name }} {{ detail.address.mobile }}
          </div>
          <div class="address-text">{{ detail.address.full_address }}</div>
        </div>
      </div>

      <!-- 商品信息 -->
      <div class="goods-card">
        <div class="goods-header">
          <span class="order-no">{{ $t('order.order_no') }}：{{ detail.order_no }}</span>
          <van-tag :type="statusType(detail.status)">{{ statusText(detail.status) }}</van-tag>
        </div>
        <div class="goods-list">
          <div class="goods-item">
            <img :src="detail.goods_image || placeholder" class="goods-img" />
            <div class="goods-info">
              <div class="goods-name ellipsis">{{ detail.goods_name }}</div>
              <div class="goods-meta">
                <span class="goods-price">{{ money(detail.price) }}</span>
                <span class="goods-count">x{{ detail.qty }}</span>
              </div>
            </div>
          </div>
        </div>
        <div class="goods-footer">
          <div class="total-row">
            <span>{{ $t('orderDetails.goods_total') }}</span>
            <span class="total-price">{{ money(detail.total) }}</span>
          </div>
        </div>
      </div>

      <!-- 订单信息 -->
      <div class="info-card">
        <div class="info-row">
          <span class="info-label">{{ $t('order.order_time') }}</span>
          <span class="info-value">{{ detail.created_at }}</span>
        </div>
        <div class="info-row">
          <span class="info-label">{{ $t('order.pay_method') }}</span>
          <span class="info-value">{{ detail.pay_type_text || $t('order.pay_online') }}</span>
        </div>
        <div class="info-row" v-if="detail.pay_time">
          <span class="info-label">{{ $t('rechargeDetail.pay_time') }}</span>
          <span class="info-value">{{ formatTime(detail.pay_time) }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import originalApi from '../../utils/originalApi'
import { formatOrderMoney } from '../../utils/shopMoney'
import { useI18n } from 'vue-i18n'
const { t } = useI18n()

const route = useRoute()
const loading = ref(true)
const error = ref(false)
const detail = ref(null)
const money = value => formatOrderMoney(value, detail.value, t('shopContract.amount_review'))
const placeholder = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="200"%3E%3Crect fill="%23eee" width="200" height="200"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="14" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EImage%3C/text%3E%3C/svg%3E'

const statusType = (status) => {
  const map = { 0: 'warning', 1: 'primary', 2: 'success', 3: 'default' }
  return map[status] || 'default'
}
const statusText = (status) => {
  const map = { 0:t('MyOrders.status_pending'),1:t('MyOrders.status_paid'),2:t('MyOrders.status_shipped'),3:t('MyOrders.status_completed'),4:t('MyOrders.status_cancelled'),9:t('MyOrders.status_cancelled') }
  return map[status] || t('MyOrders.status_unknown')
}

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
    const orderId = route.query.order_id
    if (!orderId) {
      error.value = true
      return
    }
    const res = await originalApi.get('/order/get_goods_order_info', {
      params: { order_id: orderId }
    })
    // originalApi 拦截器直接返回 data 字段
    detail.value = res || null
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.order-details {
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

.logistics-card {
  padding: 14px 16px;
  margin-bottom: 10px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.logistics-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}
.logistics-title {
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
}
.logistics-status {
  font-size: var(--fs-sm);
  color: var(--brand-primary-text);
  margin-bottom: 4px;
}
.logistics-time {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
}

.address-card {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 14px 16px;
  margin-bottom: 10px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.address-info { flex: 1; min-width: 0; }
.address-user {
  font-size: var(--fs-sm);
  font-weight: var(--fw-medium);
  color: var(--text-primary);
  margin-bottom: 4px;
}
.address-text {
  font-size: var(--fs-xs);
  color: var(--text-secondary);
  line-height: 1.5;
}

.goods-card {
  padding: 14px 16px;
  margin-bottom: 10px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.goods-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--divider);
}
.order-no {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
}
.goods-item {
  display: flex;
  gap: 10px;
  margin-bottom: 10px;
}
.goods-img {
  width: 80px;
  height: 80px;
  border-radius: var(--radius-sm);
  object-fit: cover;
  flex-shrink: 0;
}
.goods-info { flex: 1; min-width: 0; }
.goods-name {
  font-size: var(--fs-sm);
  color: var(--text-primary);
  margin-bottom: 6px;
}
.goods-meta {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.goods-price {
  font-size: var(--fs-sm);
  font-weight: var(--fw-bold);
  color: var(--brand-primary-text);
}
.goods-count {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
}
.goods-footer {
  padding-top: 10px;
  border-top: 1px solid var(--divider);
}
.total-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: var(--fs-sm);
  color: var(--text-secondary);
}
.total-price {
  font-size: var(--fs-lg);
  font-weight: var(--fw-bold);
  color: var(--brand-primary-text);
}

.info-card {
  padding: 14px 16px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.info-row {
  display: flex;
  justify-content: space-between;
  padding: 8px 0;
  border-bottom: 1px solid var(--divider);
}
.info-row:last-child { border-bottom: none; }
.info-label {
  font-size: var(--fs-sm);
  color: var(--text-placeholder);
}
.info-value {
  font-size: var(--fs-sm);
  color: var(--text-primary);
}
</style>
