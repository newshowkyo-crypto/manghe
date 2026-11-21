<template>
  <div class="page">
    <van-nav-bar :title="$t('MyOrders.title')" left-arrow @click-left="$router.back()" />
    
    <div v-if="loading" class="loading-wrap">
      <van-loading size="24px" vertical>{{ $t('common.loading') }}</van-loading>
    </div>
    
    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="$t('commonPage.loading_failed')">
        <van-button type="primary" round @click="loadOrders">{{ $t('commonPage.reload') }}</van-button>
      </van-empty>
    </div>
    
    <div v-else-if="orders.length === 0" class="empty-wrap">
      <van-empty :description="$t('MyOrders.no_orders')" />
    </div>
    
    <div v-else class="order-list">
      <div
        class="order-card"
        v-for="order in orders"
        :key="order.id"
        @click="viewDetail(order)"
      >
        <div class="order-header">
          <span class="order-no">{{ order.order_no }}</span>
          <span class="order-status" :class="`status-${order.status}`">
            {{ statusText(order.status) }}
          </span>
        </div>
        <div class="order-body">
          <img :src="order.goods_image || placeholder" class="goods-img" />
          <div class="goods-info">
            <div class="goods-name">{{ order.goods_name }}</div>
            <div class="goods-price">{{ money(order.price, order) }} x {{ order.qty }}</div>
          </div>
        </div>
        <div class="order-footer">
          <span class="order-time">{{ order.created_at }}</span>
          <span class="order-total">{{ $t('MyOrders.total_label') }}：{{ money(order.total, order) }}</span>
        </div>
      </div>
    </div>
    <van-button v-if="!loading && !error && orders.length < total" block :loading="loadingMore" @click="loadMore">{{ $t('shopContract.load_more') }}</van-button>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import originalApi from '../utils/originalApi'
import { formatOrderMoney } from '../utils/shopMoney'

const { t } = useI18n()
const router = useRouter()

const loading = ref(true)
const error = ref(false)
const orders = ref([])
const total = ref(0), page = ref(1), loadingMore = ref(false)
const money = (value, order) => formatOrderMoney(value, order, t('shopContract.amount_review'))
const placeholder = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="80" height="80"%3E%3Crect fill="%23eee" width="80" height="80"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="12" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EImage%3C/text%3E%3C/svg%3E'

const statusText = (status) => {
  const map = {
    0: t('MyOrders.status_pending'),
    1: t('MyOrders.status_paid'),
    2: t('MyOrders.status_shipped'),
    3: t('MyOrders.status_completed'),
    4: t('MyOrders.status_cancelled'),
    9: t('MyOrders.status_cancelled')
  }
  return map[status] || t('MyOrders.status_unknown')
}

const loadOrders = async () => {
  loading.value = true
  error.value = false
  try {
    const res = await originalApi.get('/order/get_goods_order', { params: { page: 1 } })
    orders.value = res?.list || []
    total.value = res?.total || 0
    page.value = 1
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

const loadMore = async () => {
  if (loadingMore.value) return
  loadingMore.value = true
  try {
    const res = await originalApi.get('/order/get_goods_order', { params: { page: page.value + 1 } })
    orders.value.push(...res.list)
    total.value = res.total
    page.value++
  } finally { loadingMore.value = false }
}
const viewDetail = (order) => {
  router.push(`/pages/my/orderDetails/index?order_id=${order.id}`)
}

onMounted(loadOrders)
</script>

<style scoped>
.page { min-height: 100vh; background: var(--bg-page); }
.loading-wrap, .error-wrap, .empty-wrap {
  display: flex;
  justify-content: center;
  align-items: center;
  padding-top: 100px;
}
.order-list { padding: 12px; }
.order-card {
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  padding: 12px;
  margin-bottom: 10px;
  box-shadow: var(--shadow-card);
}
.order-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 10px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--divider);
}
.order-no { font-size: var(--fs-sm); color: var(--text-secondary); }
.order-status { font-size: var(--fs-sm); font-weight: var(--fw-medium); }
.status-0 { color: var(--warning-color, #ff976a); }
.status-1 { color: var(--brand-primary); }
.status-2 { color: var(--info-color, #1989fa); }
.status-3 { color: var(--success-color, #07c160); }
.status-4 { color: var(--text-placeholder); }
.order-body { display: flex; gap: 10px; margin-bottom: 10px; }
.goods-img { width: 80px; height: 80px; border-radius: var(--radius-md); object-fit: cover; }
.goods-info { flex: 1; display: flex; flex-direction: column; justify-content: space-between; }
.goods-name { font-size: var(--fs-md); color: var(--text-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.goods-price { font-size: var(--fs-sm); color: var(--text-secondary); }
.order-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-top: 8px;
  border-top: 1px solid var(--divider);
}
.order-time { font-size: var(--fs-xs); color: var(--text-placeholder); }
.order-total { font-size: var(--fs-sm); color: var(--brand-primary); font-weight: var(--fw-bold); }
</style>
