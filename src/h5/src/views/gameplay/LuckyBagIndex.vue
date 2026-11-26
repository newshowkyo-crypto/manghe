<template>
  <div class="lucky-bag">
    <van-nav-bar :title="$t('luckyBagIndex.title')" left-arrow @click-left="$router.back()" />

    <!-- 福袋说明 -->
    <div class="intro-banner">
      <div class="intro-icon">
        <van-icon name="bag-o" size="24" color="var(--c-on-light)" />
      </div>
      <div class="intro-text">
        <div class="intro-title">{{ $t('luckyBagIndex.intro_title') }}</div>
        <div class="intro-desc">{{ $t('luckyBagIndex.intro_desc') }}</div>
      </div>
    </div>

    <!-- 加载骨架 -->
    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-card" v-for="i in 4" :key="i">
        <div class="skeleton-img skeleton"></div>
        <div class="skeleton-line skeleton"></div>
        <div class="skeleton-line short skeleton"></div>
      </div>
    </div>

    <!-- 错误 -->
    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="$t('luckyBagIndex.load_failed')">
        <van-button type="primary" round @click="loadData">{{ $t('luckyBagIndex.reload') }}</van-button>
      </van-empty>
    </div>

    <!-- 空状态 -->
    <van-empty v-else-if="!boxList.length" :description="$t('luckyBagIndex.empty')" />

    <!-- 福袋卡片网格 -->
    <div v-else class="box-grid">
      <div class="box-card" v-for="box in boxList" :key="box.id" @click="goDetail(box.id)">
        <div class="cover-wrap">
          <img :src="box.cover_image || placeholder" class="box-cover" />
          <!-- 必出标签 -->
          <div class="must-badge">
            <van-icon name="gift-o" size="12" color="#fff" />
            <span>{{ $t('luckyBagIndex.must_badge') }}</span>
          </div>
        </div>
        <div class="box-info">
          <div class="box-name ellipsis">{{ box.name }}</div>
          <div class="box-meta">
            <span class="prize-count">{{ $t('luckyBagIndex.prize_count', { count: box.goods_count ?? 0 }) }}</span>
            <van-tag type="primary" size="mini" v-if="box.guarantee">{{ $t('luckyBagIndex.guarantee', { value: box.guarantee }) }}</van-tag>
          </div>
          <div class="box-bottom">
            <span class="box-price">{{ $formatCurrency(box.price, { divideBy100: false }) }}</span>
            <van-button size="mini" type="primary" round @click.stop="goDetail(box.id)">
              {{ $t('luckyBagIndex.open_bag') }}
            </van-button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import api from '../../utils/api'

const router = useRouter()
const boxList = ref([])
const loading = ref(true)
const error = ref(false)
const placeholder = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="200"%3E%3Crect fill="%23eee" width="200" height="200"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="14" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EImage%3C/text%3E%3C/svg%3E'

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    const res = await api.get('/box/list', { params: { type: 4 } })
    boxList.value = res.data?.list || res.data || []
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

const goDetail = (id) => {
  router.push(`/box/${id}`)
}

onMounted(loadData)
</script>

<style scoped>
.lucky-bag {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 20px;
}

.intro-banner {
  display: flex;
  align-items: center;
  margin: 12px;
  padding: 14px 16px;
  background: var(--brand-gradient);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-brand);
}
.intro-icon {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.2);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-right: 12px;
  flex-shrink: 0;
}
.intro-title {
  font-size: var(--fs-lg);
  font-weight: var(--fw-bold);
  color: var(--c-on-light);
}
.intro-desc {
  font-size: var(--fs-sm);
  color: var(--c-on-light);
  margin-top: 2px;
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
  height: 140px;
}
.skeleton-line {
  height: 14px;
  margin: 10px 12px 0;
}
.skeleton-line.short { width: 60%; margin-bottom: 12px; }

.box-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
  padding: 12px;
}
.box-card {
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  overflow: hidden;
  box-shadow: var(--shadow-card);
  transition: transform 0.2s;
}
.box-card:active { transform: scale(0.97); }
.cover-wrap { position: relative; }
.box-cover {
  width: 100%;
  height: 140px;
  object-fit: cover;
}
.must-badge {
  position: absolute;
  top: 8px;
  left: 8px;
  display: flex;
  align-items: center;
  gap: 3px;
  padding: 2px 8px;
  background: var(--c-solid-danger);
  color: #fff;
  font-size: var(--fs-xs);
  border-radius: var(--radius-full);
}
.box-info { padding: 8px 10px 10px; }
.box-name {
  font-size: var(--fs-md);
  font-weight: var(--fw-medium);
  color: var(--text-primary);
  margin-bottom: 6px;
}
.box-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 6px;
  min-height: 20px;
}
.prize-count {
  font-size: var(--fs-xs);
  color: var(--text-secondary);
}
.box-bottom {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.box-price {
  color: var(--brand-primary-text);
  font-size: var(--fs-lg);
  font-weight: var(--fw-bold);
}
</style>
