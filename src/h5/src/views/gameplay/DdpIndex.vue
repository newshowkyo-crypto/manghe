<template>
  <div class="ddp-index">
    <van-nav-bar :title="$t('ddpIndex.title')" left-arrow @click-left="$router.back()" />

    <!-- 累积配置信息 -->
    <div class="config-card">
      <div class="config-title">
        <van-icon name="info-o" size="16" color="var(--brand-primary-text)" />
        <span>{{ $t('ddpIndex.config_title') }}</span>
      </div>
      <div class="config-grid">
        <div class="config-item">
          <div class="config-label">{{ $t('ddpIndex.threshold') }}</div>
          <div class="config-value">{{ accumulateConfig.threshold }}</div>
        </div>
        <div class="config-item">
          <div class="config-label">{{ $t('ddpIndex.min_accumulate') }}</div>
          <div class="config-value">{{ accumulateConfig.min }}</div>
        </div>
        <div class="config-item">
          <div class="config-label">{{ $t('ddpIndex.max_accumulate') }}</div>
          <div class="config-value">{{ accumulateConfig.max }}</div>
        </div>
      </div>
      <div class="config-tip">
        {{ $t('ddpIndex.config_tip') }}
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
      <van-empty image="error" :description="$t('ddpIndex.load_failed')">
        <van-button type="primary" round @click="loadData">{{ $t('ddpIndex.reload') }}</van-button>
      </van-empty>
    </div>

    <!-- 空状态 -->
    <van-empty v-else-if="!boxList.length" :description="$t('ddpIndex.empty')" />

    <!-- 卡片列表 -->
    <div v-else class="box-list">
      <div class="ddp-card" role="button" tabindex="0" @keydown.enter.self.prevent="$event.currentTarget.click()" @keydown.space.self.prevent="$event.currentTarget.click()" v-for="box in boxList" :key="box.id" @click="goDetail(box.id)">
        <div class="card-left">
          <img :src="box.cover_image || placeholder" class="box-cover" />
        </div>
        <div class="card-right">
          <div class="box-name ellipsis">{{ box.name }}</div>
          <div class="box-meta">
            <span class="price">{{ $formatCurrency(box.price, { divideBy100: false }) }}</span>
            <span class="stock">{{ $t('ddpIndex.stock_remain') }} {{ box.remain_count ?? 0 }}</span>
          </div>
          <div class="chess-info">
            <van-icon name="medal-o" size="14" color="var(--brand-primary-text)" />
            <span>{{ $t('ddpIndex.chess_count', { count: box.chess_count ?? 0 }) }}</span>
          </div>
          <!-- 累积进度 -->
          <div class="progress-wrap">
            <div class="progress-bar">
              <div
                class="progress-fill"
                :style="{ width: getProgress(box) + '%' }"
              ></div>
            </div>
            <span class="progress-text">{{ getProgress(box) }}%</span>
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

// 对对碰累积配置
const accumulateConfig = ref({
  threshold: 5,
  min: 1,
  max: 10,
})

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    const res = await api.get('/box/list', { params: { type: 3 } })
    boxList.value = res.data?.list || res.data || []
    // 如果返回了累积配置，更新
    if (res.data?.match_accumulate) {
      accumulateConfig.value = res.data.match_accumulate
    }
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

const getProgress = (box) => {
  const count = box.chess_count ?? 0
  const threshold = accumulateConfig.value.threshold || 5
  return Math.min(Math.round((count / threshold) * 100), 100)
}

const goDetail = (id) => {
  router.push(`/box/${id}`)
}

onMounted(loadData)
</script>

<style scoped>
.ddp-index {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 20px;
}

.config-card {
  margin: 12px;
  padding: 14px 16px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.config-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin-bottom: 12px;
}
.config-grid {
  display: flex;
  justify-content: space-around;
  margin-bottom: 10px;
}
.config-item { text-align: center; }
.config-label {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
  margin-bottom: 4px;
}
.config-value {
  font-size: var(--fs-xl);
  font-weight: var(--fw-bold);
  color: var(--brand-primary-text);
}
.config-tip {
  font-size: var(--fs-xs);
  color: var(--text-secondary);
  line-height: 1.5;
  padding-top: 8px;
  border-top: 1px solid var(--divider);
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

.box-list { padding: 0 12px; }
.ddp-card {
  display: flex;
  align-items: center;
  padding: 12px;
  margin-bottom: 10px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  transition: transform 0.2s;
}
.ddp-card:active { transform: scale(0.98); }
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
.box-meta .stock {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
}
.chess-info {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: var(--fs-xs);
  color: var(--text-secondary);
  margin-bottom: 8px;
}
.progress-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
}
.progress-bar {
  flex: 1;
  height: 6px;
  background: var(--bg-muted);
  border-radius: var(--radius-full);
  overflow: hidden;
}
.progress-fill {
  height: 100%;
  background: var(--brand-gradient);
  border-radius: var(--radius-full);
  transition: width 0.3s;
}
.progress-text {
  font-size: var(--fs-xs);
  color: var(--brand-primary-text);
  font-weight: var(--fw-bold);
  min-width: 36px;
  text-align: right;
}
</style>
