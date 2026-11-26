<!-- 原版页面路径: /pages/shop/advanced -->
<template>
  <div class="shop-advanced">
    <van-nav-bar :title="$t('advanced.title')" left-arrow @click-left="$router.back()" />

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

    <template v-else>
      <!-- Tab 切换 -->
      <van-tabs v-model:active="activeTab" sticky>
        <van-tab :title="$t('advanced.goods_list')" name="goods" />
        <van-tab :title="$t('advanced.win_records')" name="records" />
      </van-tabs>

      <!-- 商品列表 -->
      <div v-if="activeTab === 'goods'" class="goods-grid">
        <div class="goods-card" v-for="item in goodsList" :key="item.id" @click="goDetail(item.id)">
          <img :src="item.image || placeholder" class="goods-img" />
          <div class="goods-info">
            <div class="goods-name ellipsis">{{ item.name }}</div>
            <div class="goods-meta">
              <span class="price">{{ $formatCurrency(item.price, { divideBy100: false }) }}</span>
              <span class="stock">{{ $t('advanced.stock_label') }} {{ item.stock || 0 }}</span>
            </div>
            <div class="goods-desc">{{ item.desc }}</div>
          </div>
        </div>
        <van-empty v-if="!goodsList.length" :description="$t('advanced.no_goods')" />
      </div>

      <!-- 中奖记录 -->
      <div v-else class="record-list">
        <div class="record-item" v-for="item in recordList" :key="item.id">
          <img :src="item.prize_image || placeholder" class="record-img" />
          <div class="record-info">
            <div class="record-name">{{ item.prize_name }}</div>
            <div class="record-time">{{ formatTime(item.create_time) }}</div>
          </div>
          <van-tag type="success">{{ $t('advanced.won') }}</van-tag>
        </div>
        <van-empty v-if="!recordList.length" :description="$t('advanced.no_records')" />
      </div>
    </template>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import originalApi from '../../utils/originalApi'

const router = useRouter()
const loading = ref(true)
const error = ref(false)
const activeTab = ref('goods')
const goodsList = ref([])
const recordList = ref([])
const placeholder = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="200"%3E%3Crect fill="%23eee" width="200" height="200"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="14" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EImage%3C/text%3E%3C/svg%3E'

const formatTime = (ts) => {
  if (!ts) return ''
  const d = new Date(ts)
  if (isNaN(d.getTime())) return ts
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const goDetail = (id) => {
  router.push(`/shop/goodsDetails?id=${id}`)
}

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    const [goodsRes, recordRes] = await Promise.all([
      originalApi.get('/common/get_goods_list'),
      originalApi.get('/order/get_prize_record')
    ])
    goodsList.value = goodsRes?.data?.list || goodsRes?.data || []
    recordList.value = recordRes?.data?.list || recordRes?.data || []
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.shop-advanced {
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

.record-list { padding: 12px; }
.record-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px;
  margin-bottom: 8px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-md);
}
.record-img {
  width: 60px;
  height: 60px;
  border-radius: var(--radius-sm);
  object-fit: cover;
}
.record-info { flex: 1; min-width: 0; }
.record-name {
  font-size: var(--fs-sm);
  font-weight: var(--fw-medium);
  color: var(--text-primary);
}
.record-time {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
  margin-top: 2px;
}
</style>
