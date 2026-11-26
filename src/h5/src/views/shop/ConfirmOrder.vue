<!-- 原版页面路径: /pages/shop/confirmOrder -->
<template>
  <div class="confirm-order">
    <van-nav-bar :title="$t('confirmOrder.title')" left-arrow @click-left="$router.back()" />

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
      <van-empty image="error" :description="$t('commonPage.loading_failed')">
        <van-button type="primary" round @click="loadData">{{ $t('commonPage.reload') }}</van-button>
      </van-empty>
    </div>

    <van-empty v-else-if="!goodsInfo" :description="$t('confirmOrder.goods_not_exist')" />

    <div v-else class="order-content">
      <!-- 收货地址 -->
      <div class="address-card" @click="showAddressPicker = true">
        <van-icon name="location-o" size="20" color="var(--brand-primary-text)" />
        <div class="address-info" v-if="selectedAddress">
          <div class="address-user">
            {{ selectedAddress.name }} {{ selectedAddress.mobile }}
          </div>
          <div class="address-text">{{ selectedAddress.full_address }}</div>
        </div>
        <div class="address-info empty" v-else>
          <div class="address-text">{{ $t('confirmOrder.select_address') }}</div>
        </div>
        <van-icon name="arrow" size="16" color="var(--text-placeholder)" />
      </div>

      <!-- 商品信息 -->
      <div class="goods-card">
        <div class="goods-header">
          <img :src="goodsInfo.image || placeholder" class="goods-img" />
          <div class="goods-info">
            <div class="goods-name ellipsis">{{ goodsInfo.name }}</div>
            <div class="goods-price">{{ money(quote?.unit_price) }}</div>
          </div>
          <div class="goods-count">x{{ quantity }}</div>
        </div>
      </div>

      <!-- 数量选择 -->
      <div class="quantity-card">
        <span class="label">{{ $t('confirmOrder.buy_quantity') }}</span>
        <van-stepper v-model="quantity" :disabled="!!pendingIntent || submitting" :min="1" :max="goodsInfo.stock === -1 ? 50 : Math.min(goodsInfo.stock, 50)" />
      </div>

      <!-- 订单金额 -->
      <div class="amount-card">
        <div class="amount-row">
          <span>{{ $t('confirmOrder.goods_amount') }}</span>
          <span>{{ money(quote?.unit_price) }}</span>
        </div>
        <div class="amount-row">
          <span>{{ $t('confirmOrder.shipping_fee') }}</span>
          <span>{{ money(quote?.shipping_minor) }}</span>
        </div>
        <div class="amount-row total">
          <span>{{ $t('confirmOrder.total_label') }}</span>
          <span class="total-price">{{ money(quote?.total) }}</span>
        </div>
      </div>

      <!-- 底部操作栏 -->
      <div class="action-bar">
        <div class="total-info">
          <span class="label">{{ $t('confirmOrder.total_colon') }}</span>
          <span class="price">{{ money(quote?.total) }}</span>
        </div>
        <van-button type="primary" round :loading="submitting" :disabled="!quote || quoting" @click="handleSubmit">
          {{ $t('confirmOrder.submit_order') }}
        </van-button>
      </div>
    </div>

    <!-- 地址选择 -->
    <van-popup v-model:show="showAddressPicker" round position="bottom" :style="{ height: '60%' }">
      <div class="popup-content">
        <div class="popup-title">{{ $t('confirmOrder.select_shipping_address') }}</div>
        <div class="address-list">
          <div
            class="address-option"
            v-for="addr in addressList"
            :key="addr.id"
            :class="{ active: selectedAddress?.id === addr.id }"
            @click="selectAddress(addr)"
          >
            <div class="addr-name">{{ addr.name }} {{ addr.mobile }}</div>
            <div class="addr-text">{{ addr.full_address }}</div>
            <van-icon v-if="selectedAddress?.id === addr.id" name="checked" color="var(--brand-primary-text)" />
          </div>
          <van-empty v-if="!addressList.length" :description="$t('confirmOrder.no_address')" />
        </div>
      </div>
    </van-popup>
  </div>
</template>

<script setup>
import { ref, watch, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { showToast } from 'vant'
import originalApi from '../../utils/originalApi'
import { formatOrderMoney } from '../../utils/shopMoney'

const { t } = useI18n()

const route = useRoute()
const router = useRouter()
const loading = ref(true)
const error = ref(false)
const goodsInfo = ref(null)
const addressList = ref([])
const selectedAddress = ref(null)
const quantity = ref(1)
const showAddressPicker = ref(false)
const placeholder = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="200"%3E%3Crect fill="%23eee" width="200" height="200"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="14" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EImage%3C/text%3E%3C/svg%3E'

const quote = ref(null), quoting = ref(false), submitting = ref(false), pendingIntent = ref(null)
const intentKey = () => `shop_purchase_intent:${goodsInfo.value?.id}`
let quoteSequence = 0
const money = value => formatOrderMoney(value, quote.value, t('shopContract.amount_review'))
const refreshQuote = async () => {
  const sequence = ++quoteSequence
  quote.value = null
  if (!goodsInfo.value) return
  if (pendingIntent.value) { quote.value = pendingIntent.value.quote; return }
  quoting.value = true
  try {
    const result = await originalApi.post('/pay/quote_goods', { goods_id: goodsInfo.value.id, count: quantity.value })
    if (sequence === quoteSequence) quote.value = result
  } finally { if (sequence === quoteSequence) quoting.value = false }
}
watch(quantity, () => { refreshQuote().catch(() => {}) })

const selectAddress = (addr) => {
  if (pendingIntent.value || submitting.value) return
  selectedAddress.value = addr
  showAddressPicker.value = false
}

const handleSubmit = async () => {
  if (submitting.value || !quote.value || quoting.value) return
  if (!selectedAddress.value && !pendingIntent.value) { showToast(t('confirmOrder.select_address_toast')); return }
  const body = pendingIntent.value?.body || { goods_id: goodsInfo.value.id, count: quantity.value, address_id: selectedAddress.value.id, quote_hash: quote.value.quote_hash }
  const intent = pendingIntent.value || { body, quote:quote.value, request_id:crypto.randomUUID() }
  pendingIntent.value = intent
  sessionStorage.setItem(intentKey(), JSON.stringify(intent))
  submitting.value = true
  try {
    const result = await originalApi.post('/pay/buy_goods_to_warehouse', { ...intent.body, request_id: intent.request_id })
    await router.replace({ path:'/pages/shop/paySuccess', query:{ order_no:result.order_no } })
    sessionStorage.removeItem(intentKey())
    pendingIntent.value = null
  } catch (error) {
    // Only definitive no-write business rejections allow a new intent; an uncertain
    // network/storage result must retry the exact original body and quote.
    if ([400,404,409].includes(error.businessCode)) {
      // A stale quote_hash is a definitive rejection; refresh before the next attempt.
      if (error.businessCode===409 && error.message===t('shopContract.amount_review')) {
        sessionStorage.removeItem(intentKey())
        pendingIntent.value = null
        await refreshQuote().catch(() => {})
      }
    }
  } finally { submitting.value = false }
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
    const [goodsRes, addressRes] = await Promise.all([
      originalApi.get('/common/get_goods_info', { params: { id } }),
      originalApi.get('/member/my_address')
    ])
    // originalApi 拦截器直接返回 data 字段
    goodsInfo.value = goodsRes || null
    addressList.value = addressRes?.list || addressRes || []
    if (addressList.value.length > 0) {
      selectedAddress.value = addressList.value[0]
    }
    try {
      const saved = JSON.parse(sessionStorage.getItem(intentKey()) || 'null')
      if (saved?.body?.goods_id === goodsInfo.value.id && saved.request_id && saved.quote) {
        pendingIntent.value = saved
        quantity.value = saved.body.count
        selectedAddress.value = addressList.value.find(a => a.id === saved.body.address_id) || null
      }
    } catch {}
    await refreshQuote()
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.confirm-order {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 80px;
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

.order-content { padding: 12px; }

.address-card {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 16px;
  margin-bottom: 10px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.address-info { flex: 1; min-width: 0; }
.address-info.empty .address-text {
  color: var(--text-placeholder);
}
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
  align-items: center;
  gap: 10px;
}
.goods-img {
  width: 80px;
  height: 80px;
  border-radius: var(--radius-sm);
  object-fit: cover;
}
.goods-info { flex: 1; min-width: 0; }
.goods-name {
  font-size: var(--fs-sm);
  color: var(--text-primary);
  margin-bottom: 6px;
}
.goods-price {
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: var(--brand-primary-text);
}
.goods-count {
  font-size: var(--fs-sm);
  color: var(--text-placeholder);
}

.quantity-card {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 14px 16px;
  margin-bottom: 10px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.quantity-card .label {
  font-size: var(--fs-sm);
  color: var(--text-primary);
}

.amount-card {
  padding: 14px 16px;
  margin-bottom: 10px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.amount-row {
  display: flex;
  justify-content: space-between;
  padding: 8px 0;
  font-size: var(--fs-sm);
  color: var(--text-secondary);
}
.amount-row.total {
  border-top: 1px solid var(--divider);
  padding-top: 12px;
  margin-top: 4px;
  color: var(--text-primary);
  font-weight: var(--fw-bold);
}
.total-price {
  color: var(--brand-primary-text);
  font-size: var(--fs-lg);
}

.action-bar {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  background: var(--bg-card-solid);
  box-shadow: 0 -2px 10px rgba(0,0,0,0.05);
}
.total-info .label {
  font-size: var(--fs-sm);
  color: var(--text-primary);
}
.total-info .price {
  font-size: var(--fs-xl);
  font-weight: var(--fw-bold);
  color: var(--brand-primary-text);
}

.popup-content {
  padding: 20px;
}
.popup-title {
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin-bottom: 16px;
  text-align: center;
}
.address-option {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px;
  margin-bottom: 8px;
  background: var(--bg-muted);
  border-radius: var(--radius-md);
  border: 1px solid transparent;
  transition: all 0.2s;
}
.address-option.active {
  border-color: var(--brand-primary-text);
  background: rgba(238, 10, 36, 0.05);
}
.addr-name {
  font-size: var(--fs-sm);
  font-weight: var(--fw-medium);
  color: var(--text-primary);
  margin-bottom: 4px;
}
.addr-text {
  font-size: var(--fs-xs);
  color: var(--text-secondary);
  flex: 1;
}
</style>
