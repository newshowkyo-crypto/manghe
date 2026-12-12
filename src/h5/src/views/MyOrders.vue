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

    <!-- LOOP-K N04（G-12）：「我的订单」只展示本站有效记录（开盒记录），旧商城订单不再展示 -->
    <div v-else class="order-list">
      <div class="order-card" v-for="item in orders" :key="item.open_id">
        <div class="order-header">
          <span class="order-no">{{ item.box_name || item.box_id }}</span>
          <span class="order-status">{{ prizeStatus(item.prize_status) }}</span>
        </div>
        <div class="order-body">
          <img :src="item.goods_image || placeholder" class="goods-img" />
          <div class="goods-info">
            <div class="goods-name">{{ item.goods_name }}</div>
            <div class="goods-price" v-if="item.value_cents != null">{{ $t('Warehouse.value_label') }} {{ money(item.value_cents) }}</div>
          </div>
        </div>
        <div class="order-footer">
          <span class="order-time">{{ item.created_at }}</span>
          <span class="order-total">{{ shortId(item.open_id) }}</span>
        </div>
      </div>
    </div>
    <van-button v-if="!loading && !error && orders.length < total" block :loading="loadingMore" @click="loadMore">{{ $t('shopContract.load_more') }}</van-button>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import api from '../utils/api'
import { fmtMinor } from '../utils/money'

const { t } = useI18n()

const loading = ref(true)
const error = ref(false)
const orders = ref([])
const total = ref(0), page = ref(1), loadingMore = ref(false)
const money = (cents) => fmtMinor(cents)
const placeholder = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="80" height="80"%3E%3Crect fill="%23eee" width="80" height="80"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="12" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EImage%3C/text%3E%3C/svg%3E'

// prize_record.status：0 待处理 / 1 已回购 / 2 发货中 / 4 已收（G-12）
const prizeStatus = (status) => {
  const map = {
    0: t('Warehouse.status_in_stock'),
    1: t('Warehouse.status_exchanged'),
    2: t('Warehouse.status_shipped'),
    4: t('Warehouse.status_received'),
  }
  return map[status] || t('MyOrders.status_unknown')
}
const shortId = (s) => String(s || '').slice(0, 18)

const loadOrders = async () => {
  loading.value = true
  error.value = false
  try {
    const res = await api.get('/fair/opens', { params: { page: 1, limit: 20 } })
    orders.value = (res.data && res.data.list) || []
    total.value = (res.data && res.data.total) || 0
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
    const res = await api.get('/fair/opens', { params: { page: page.value + 1, limit: 20 } })
    const list = (res.data && res.data.list) || []
    orders.value.push(...list)
    total.value = (res.data && res.data.total) || total.value
    page.value++
  } finally { loadingMore.value = false }
}

onMounted(loadOrders)
</script>

<style scoped>
.page { min-height: 100vh; background: var(--bg-page); }
.loading-wrap, .error-wrap, .empty-wrap {
  display: flex;
  justify-content: center;
  align-items: center;
  padding: clamp(24px, 8vh, 80px) 16px;
}
.order-list { padding: 12px; }
.order-card {
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  padding: 12px;
  margin-bottom: 10px;
  box-shadow: var(--shadow-card);
}
.order-header, .order-footer { flex-wrap: wrap; gap: 8px; overflow-wrap: anywhere; }
.order-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 10px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--divider);
}
.order-no { font-size: var(--fs-sm); color: var(--text-secondary); }
.order-status { font-size: var(--fs-sm); font-weight: var(--fw-medium); color: var(--brand-primary-text); }
.order-body { display: flex; gap: 10px; margin-bottom: 10px; }
.goods-img { width: 80px; height: 80px; border-radius: var(--radius-md); object-fit: cover; }
.goods-info { min-width: 0; flex: 1; display: flex; flex-direction: column; justify-content: space-between; }
.goods-name { font-size: var(--fs-md); color: var(--text-primary); line-height: 1.45; overflow-wrap: anywhere; }
.goods-price { font-size: var(--fs-sm); color: var(--text-secondary); }
.order-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-top: 8px;
  border-top: 1px solid var(--divider);
}
.order-time { font-size: var(--fs-xs); color: var(--text-placeholder); }
.order-total { font-size: 14px; font-weight: 600; color: var(--text-primary); font-variant-numeric: tabular-nums; }
</style>
