<!-- 原版页面路径: /pages/shop/goodsDetails -->
<template>
  <div class="goods-details">
    <van-nav-bar :title="$t('goodsDetails.title')" left-arrow @click-left="$router.back()" />

    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-img skeleton"></div>
      <div class="skeleton-line skeleton"></div>
      <div class="skeleton-line short skeleton"></div>
      <div class="skeleton-block skeleton"></div>
    </div>

    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="$t('commonPage.loading_failed')">
        <van-button type="primary" round @click="loadData">{{ $t('commonPage.reload') }}</van-button>
      </van-empty>
    </div>

    <van-empty v-else-if="!goodsInfo" :description="$t('confirmOrder.goods_not_exist')" />

    <div v-else class="goods-detail">
      <!-- 商品图片 -->
      <div class="goods-image-wrap">
        <img :src="goodsInfo.image || placeholder" class="goods-image" />
      </div>

      <!-- 商品信息 -->
      <div class="goods-info-card">
        <div class="goods-price-row">
          <span class="price">{{ $formatCurrency(goodsInfo.price, { divideBy100: false }) }}</span>
          <span class="original-price" v-if="goodsInfo.original_price">{{ $formatCurrency(goodsInfo.original_price, { divideBy100: false }) }}</span>
        </div>
        <div class="goods-name">{{ goodsInfo.name }}</div>
        <div class="goods-stock">
          <span>{{ $t('goodsDetails.stock_label') }}{{ goodsInfo.stock || 0 }}</span>
          <span>{{ $t('goodsDetails.sales_label') }}{{ goodsInfo.sales || 0 }}</span>
        </div>
      </div>

      <!-- 商品详情 -->
      <div class="goods-desc-card">
        <div class="card-title">{{ $t('goodsDetails.goods_detail_title') }}</div>
        <div class="card-content" v-html="sanitizeHtml(goodsInfo.content || goodsInfo.description || $t('goodsDetails.no_detail'))"></div>
      </div>

      <!-- 底部操作栏 -->
      <div class="action-bar">
        <div class="action-left">
          <van-icon name="cart-o" size="24" @click="$router.push('/shop')" />
          <van-icon name="service-o" size="24" @click="contactService" />
        </div>
        <div class="action-right">
          <van-button type="warning" round @click="addToCart">
            {{ $t('goodsDetails.add_to_cart') }}
          </van-button>
          <van-button type="primary" round @click="buyNow">
            {{ $t('goodsDetails.buy_now') }}
          </van-button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { showToast } from 'vant'
import originalApi from '../../utils/originalApi'
import { sanitizeHtml } from '../../utils/sanitize'

const { t } = useI18n()

const route = useRoute()
const router = useRouter()
const loading = ref(true)
const error = ref(false)
const goodsInfo = ref(null)
const placeholder = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="400" height="400"%3E%3Crect fill="%23eee" width="400" height="400"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="18" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EImage%3C/text%3E%3C/svg%3E'

const contactService = () => {
  router.push('/features/onlineService')
}

const addToCart = () => {
  showToast(t('goodsDetails.added_to_cart'))
}

const buyNow = () => {
  router.push(`/pages/shop/confirmOrder?id=${goodsInfo.value.id}`)
}

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    const id = route.query.id || route.query.goods_id
    if (!id) {
      error.value = true
      return
    }
    // 使用正确的 API 路径
    const res = await originalApi.get(`/goods/detail/${id}`)
    // originalApi 拦截器已返回 data，直接使用
    goodsInfo.value = res || null
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.goods-details {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 80px;
}

.skeleton-wrap { padding: 12px; }
.skeleton-img {
  width: 100%;
  height: 300px;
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
  border-radius: var(--radius-md);
}

.goods-detail { }

.goods-image-wrap {
  width: 100%;
  background: var(--bg-card-solid);
}
.goods-image {
  width: 100%;
  aspect-ratio: 1;
  object-fit: cover;
}

.goods-info-card {
  padding: 16px;
  margin: 12px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.goods-price-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 8px;
}
.price {
  font-size: 28px;
  font-weight: var(--fw-bold);
  color: var(--brand-primary-text);
}
.original-price {
  font-size: var(--fs-sm);
  color: var(--text-placeholder);
  text-decoration: line-through;
}
.goods-name {
  font-size: var(--fs-lg);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin-bottom: 8px;
}
.goods-stock {
  display: flex;
  gap: 16px;
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
}

.goods-desc-card {
  padding: 16px;
  margin: 0 12px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.card-title {
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin-bottom: 12px;
}
.card-content {
  font-size: var(--fs-sm);
  color: var(--text-regular);
  line-height: 1.6;
}
.card-content :deep(img) {
  max-width: 100%;
  border-radius: var(--radius-sm);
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
.action-left {
  display: flex;
  gap: 20px;
  color: var(--text-secondary);
}
.action-right {
  display: flex;
  gap: 10px;
}
</style>
