<!-- 原版页面路径: /pages/shop/classGoodsList -->
<template>
  <div class="class-goods-list">
    <van-nav-bar :title="title" left-arrow @click-left="$router.back()" />

    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-card" v-for="i in 4" :key="i">
        <div class="skeleton-img skeleton"></div>
        <div class="skeleton-line skeleton"></div>
        <div class="skeleton-line short skeleton"></div>
      </div>
    </div>

    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="$t('commonPage.loading_failed')">
        <van-button type="primary" round @click="loadData">{{ $t('commonPage.reload') }}</van-button>
      </van-empty>
    </div>

    <van-empty v-else-if="!goodsList.length" :description="$t('classGoodsList.no_goods')" />

    <div v-else class="goods-grid">
      <div class="goods-card" v-for="item in goodsList" :key="item.id" @click="goDetail(item.id)">
        <img :src="item.image || placeholder" class="goods-img" />
        <div class="goods-info">
          <div class="goods-name ellipsis">{{ item.name }}</div>
          <div class="goods-meta">
            <span class="price">{{ $formatCurrency(item.price, { divideBy100: false }) }}</span>
            <span class="stock">{{ $t('classGoodsList.stock_label') }} {{ item.stock || 0 }}</span>
          </div>
          <div class="goods-desc">{{ item.desc }}</div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import originalApi from '../../utils/originalApi'
import { useI18n } from 'vue-i18n' // 此前调用了 useI18n() 但未引入（未定义引用）

const route = useRoute()
const router = useRouter()
const loading = ref(true)
const error = ref(false)
const goodsList = ref([])
const placeholder = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="200"%3E%3Crect fill="%23eee" width="200" height="200"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="14" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EImage%3C/text%3E%3C/svg%3E'

const { t } = useI18n()
const title = computed(() => route.query.name || t('classGoodsList.title_default'))

const goDetail = (id) => {
  router.push(`/shop/goodsDetails?id=${id}`)
}

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    const categoryId = route.query.category_id
    const res = await originalApi.post('/common/get_goods_list', {
      category_id: categoryId || 0
    })
    goodsList.value = res?.data?.list || res?.data || []
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.class-goods-list {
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

.goods-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
  padding: 12px;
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
  justify-content: space-between;
  align-items: center;
  margin-bottom: 6px;
}
.price {
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: var(--brand-primary-text);
}
.stock {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
}
.goods-desc {
  font-size: var(--fs-xs);
  color: var(--text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
