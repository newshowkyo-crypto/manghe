<!-- 原版页面路径: /pages/home/hotBox/index -->
<template>
  <div class="hot-box">
    <van-nav-bar :title="$t('hotBox.title')" left-arrow @click-left="$router.back()" />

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

    <van-empty v-else-if="!boxList.length" :description="$t('HotBox.empty')" />

    <div v-else class="box-list">
      <div class="box-card" v-for="box in boxList" :key="box.id" @click="goDetail(box.id)">
        <div class="card-left">
          <img :src="box.cover_image || placeholder" class="box-cover" />
        </div>
        <div class="card-right">
          <div class="box-name ellipsis">{{ box.name }}</div>
          <div class="box-meta">
            <span class="price">{{ $formatCurrency(box.price, { divideBy100: false }) }}</span>
            <span class="hot-tag">
              <van-icon name="fire-o" size="12" color="var(--danger)" />
              {{ box.hot || $t('home.hot') }}
            </span>
          </div>
          <div class="box-desc">{{ box.desc }}</div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import originalApi from '../../utils/originalApi'

const router = useRouter()
const loading = ref(true)
const error = ref(false)
const boxList = ref([])
const placeholder = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="200"%3E%3Crect fill="%23eee" width="200" height="200"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="14" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EImage%3C/text%3E%3C/svg%3E'

const goDetail = (id) => {
  router.push(`/box/${id}`)
}

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    const res = await originalApi.get('/common/get_hot_blind_box')
    boxList.value = res?.data?.list || res?.data || []
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.hot-box {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 20px;
}

.skeleton-wrap { padding: 12px; }
.skeleton-card {
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  overflow: hidden;
  margin-bottom: 10px;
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

.box-list { padding: 0 12px; }
.box-card {
  display: flex;
  align-items: center;
  padding: 12px;
  margin-bottom: 10px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  transition: transform 0.2s;
}
.box-card:active { transform: scale(0.98); }
.card-left { flex-shrink: 0; }
.box-cover {
  width: 100px;
  height: 100px;
  border-radius: var(--radius-md);
  object-fit: cover;
  margin-right: 12px;
}
.card-right { flex: 1; min-width: 0; }
.box-name {
  font-size: var(--fs-lg);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin-bottom: 6px;
}
.box-meta {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 6px;
}
.box-meta .price {
  color: var(--brand-primary-text);
  font-size: var(--fs-lg);
  font-weight: var(--fw-bold);
}
.hot-tag {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: var(--fs-xs);
  color: var(--danger);
  background: rgba(238, 10, 36, 0.1);
  padding: 2px 6px;
  border-radius: var(--radius-xs);
}
.box-desc {
  font-size: var(--fs-xs);
  color: var(--text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
