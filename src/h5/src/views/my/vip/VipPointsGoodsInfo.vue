<!-- 原版页面路径: /pages/my/vip/pointsGoodsInfo -->
<template>
  <div class="points-goods-info">
    <van-nav-bar :title="$t('vip.points_goods_detail')" left-arrow @click-left="$router.back()" />

    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-img skeleton"></div>
      <div class="skeleton-line skeleton"></div>
      <div class="skeleton-line short skeleton"></div>
      <div class="skeleton-block skeleton"></div>
    </div>

    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="$t('balanceIndex.loading_failed')">
        <van-button type="primary" round @click="loadData">{{ $t('addressIndex.reload') }}</van-button>
      </van-empty>
    </div>

    <van-empty v-else-if="!detail" :description="$t('confirmOrder.goods_not_exist')" />

    <div v-else class="goods-detail">
      <!-- 商品图片 -->
      <div class="goods-image-wrap">
        <img :src="detail.image || placeholder" class="goods-image" />
      </div>

      <!-- 商品信息 -->
      <div class="goods-info-card">
        <div class="goods-name">{{ detail.name }}</div>
        <div class="goods-price">
          <span class="points-price">{{ detail.points }}</span>
          <span class="points-unit">{{ $t('nav.points') }}</span>
        </div>
        <div class="goods-stock">
          {{ $t('vip.stock_template', { count: detail.stock || 0 }) }}
        </div>
      </div>

      <!-- 商品详情 -->
      <div class="goods-desc-card">
        <div class="card-title">{{ $t('nav.goods_details') }}</div>
        <div class="card-content" v-html="sanitizeHtml(detail.content || detail.description || $t('goodsDetails.no_detail'))"></div>
      </div>

      <!-- 底部操作栏 -->
      <div class="action-bar">
        <van-button
          type="primary"
          round
          block
          :disabled="!detail.stock"
          @click="handleExchange"
        >
          {{ detail.stock > 0 ? $t('vip.exchange_now') : $t('vip.stock_insufficient') }}
        </van-button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { showToast, showDialog } from 'vant'
import originalApi from '../../../utils/originalApi'
import { sanitizeHtml } from '../../../utils/sanitize'

const { t } = useI18n()

const route = useRoute()
const loading = ref(true)
const error = ref(false)
const detail = ref(null)
const placeholder = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="400" height="400"%3E%3Crect fill="%23eee" width="400" height="400"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="18" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EImage%3C/text%3E%3C/svg%3E'

const handleExchange = () => {
  showDialog({
    title: t('vipPointsGoods.confirm_exchange_title'),
    message: t('vipPointsGoods.confirm_exchange_message', { points: detail.value.points }),
    confirmButtonText: t('vipPointsGoods.confirm_button'),
    cancelButtonText: t('vipPointsGoods.cancel_button')
  }).then(async () => {
    try {
      await originalApi.post('/integral_points_coupon/exchange', { id: detail.value.id })
      showToast(t('vipPointsGoods.exchange_success'))
    } catch (e) {
      // handled by interceptor
    }
  })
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
    const res = await originalApi.get('/integral_points_coupon/detail', { params: { id } })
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
.points-goods-info {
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
.goods-name {
  font-size: var(--fs-xl);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin-bottom: 8px;
}
.goods-price {
  display: flex;
  align-items: baseline;
  gap: 4px;
  margin-bottom: 8px;
}
.points-price {
  font-size: 28px;
  font-weight: var(--fw-bold);
  color: var(--brand-primary-text);
}
.points-unit {
  font-size: var(--fs-sm);
  color: var(--text-placeholder);
}
.goods-stock {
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
  padding: 12px 16px;
  background: var(--bg-card-solid);
  box-shadow: 0 -2px 10px rgba(0,0,0,0.05);
}
</style>
