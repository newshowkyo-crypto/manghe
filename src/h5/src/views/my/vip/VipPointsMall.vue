<!-- 原版页面路径: /pages/my/vip/pointsMall -->
<template>
  <div class="points-mall">
    <van-nav-bar :title="$t('vip.points_mall')" left-arrow @click-left="$router.back()" />

    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-card" v-for="i in 4" :key="i">
        <div class="skeleton-img skeleton"></div>
        <div class="skeleton-line skeleton"></div>
        <div class="skeleton-line short skeleton"></div>
      </div>
    </div>

    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="$t('balanceIndex.loading_failed')">
        <van-button type="primary" round @click="loadData">{{ $t('addressIndex.reload') }}</van-button>
      </van-empty>
    </div>

    <template v-else>
      <!-- 分类 Tab -->
      <van-tabs v-model:active="activeTab" sticky>
        <van-tab :title="$t('vip.coupon_tab')" name="coupon" />
        <van-tab :title="$t('vip.goods_tab')" name="goods" />
      </van-tabs>

      <!-- 分类筛选 -->
      <div class="category-bar">
        <div
          class="category-item"
          :class="{ active: activeCategory === cat.id }"
          v-for="cat in categories"
          :key="cat.id"
          @click="activeCategory = cat.id"
        >
          {{ cat.name }}
        </div>
      </div>

      <!-- 商品列表 -->
      <div class="goods-grid">
        <div class="goods-card" v-for="item in filteredGoods" :key="item.id" @click="goDetail(item.id)">
          <img :src="item.image || placeholder" class="goods-img" />
          <div class="goods-info">
            <div class="goods-name ellipsis">{{ item.name }}</div>
            <div class="goods-meta">
              <span class="points">{{ item.points }}</span>
              <span class="unit">{{ $t('nav.points') }}</span>
            </div>
            <div class="goods-stock">{{ $t('vip.stock_template', { count: item.stock || 0 }) }}</div>
          </div>
        </div>
        <van-empty v-if="!filteredGoods.length" :description="$t('shop.empty_category')" />
      </div>
    </template>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import originalApi from '../../../utils/originalApi'

const router = useRouter()
const loading = ref(true)
const error = ref(false)
const activeTab = ref('coupon')
const activeCategory = ref(0)
const categories = ref([])
const goodsList = ref([])
const placeholder = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="200"%3E%3Crect fill="%23eee" width="200" height="200"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="14" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EImage%3C/text%3E%3C/svg%3E'

const filteredGoods = computed(() => {
  return goodsList.value.filter(g => g.category_id === activeCategory.value)
})

const goDetail = (id) => {
  router.push(`/my/vip/pointsGoodsInfo?id=${id}`)
}

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    const [catRes, goodsRes] = await Promise.all([
      originalApi.get('/integral_points_goods/get_categories'),
      originalApi.get('/integral_points_goods/goods_list')
    ])
    categories.value = catRes?.data?.list || catRes?.data || []
    goodsList.value = goodsRes?.data?.list || goodsRes?.data || []
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.points-mall {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 20px;
}

.skeleton-wrap {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
  padding: 12px;
}
.skeleton-card {
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  overflow: hidden;
}
.skeleton-img {
  width: 100%;
  height: 120px;
}
.skeleton-line {
  height: 14px;
  margin: 10px 12px 0;
}
.skeleton-line.short { width: 60%; margin-bottom: 12px; }

.category-bar {
  display: flex;
  gap: 8px;
  padding: 12px;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
}
.category-item {
  flex-shrink: 0;
  padding: 6px 14px;
  font-size: var(--fs-sm);
  color: var(--text-secondary);
  background: var(--bg-card-solid);
  border-radius: var(--radius-full);
  transition: all 0.2s;
}
.category-item.active {
  color: var(--c-on-light);
  background: var(--brand-primary);
}

.goods-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
  padding: 0 12px;
}
.goods-card {
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  overflow: hidden;
  box-shadow: var(--shadow-card);
  transition: transform 0.2s;
}
.goods-card:active { transform: scale(0.98); }
.goods-img {
  width: 100%;
  aspect-ratio: 1;
  object-fit: cover;
}
.goods-info {
  padding: 10px;
}
.goods-name {
  font-size: var(--fs-sm);
  font-weight: var(--fw-medium);
  color: var(--text-primary);
  margin-bottom: 6px;
}
.goods-meta {
  display: flex;
  align-items: baseline;
  gap: 2px;
  margin-bottom: 4px;
}
.points {
  font-size: var(--fs-lg);
  font-weight: var(--fw-bold);
  color: var(--brand-primary-text);
}
.unit {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
}
.goods-stock {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
}
</style>
