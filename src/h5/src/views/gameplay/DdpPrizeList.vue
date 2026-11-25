<template>
  <div class="ddp-prize">
    <van-nav-bar :title="t('ddpPrizeList.title')" left-arrow @click-left="$router.back()" />

    <!-- 加载骨架 -->
    <div v-if="loading" class="skeleton-list">
      <div class="skeleton-row" v-for="i in 5" :key="i">
        <div class="skeleton-img skeleton"></div>
        <div class="skeleton-text">
          <div class="skeleton-line skeleton"></div>
          <div class="skeleton-line short skeleton"></div>
        </div>
      </div>
    </div>

    <!-- 错误 -->
    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="t('ddpPrizeList.load_failed')">
        <van-button type="primary" round @click="loadData">{{ t('ddpPrizeList.reload') }}</van-button>
      </van-empty>
    </div>

    <!-- 空状态 -->
    <van-empty
      v-else-if="!prizeList.length"
      :description="t('ddpPrizeList.empty')"
      image="search"
    >
      <div class="empty-tip">{{ t('ddpPrizeList.empty_tip') }}</div>
    </van-empty>

    <!-- 中奖列表 -->
    <div v-else class="prize-list">
      <div class="prize-item" v-for="item in prizeList" :key="item.id">
        <img :src="item.goods_image || placeholder" class="prize-img" />
        <div class="prize-info">
          <div class="prize-name ellipsis">{{ item.goods_name }}</div>
          <div class="prize-meta">
            <van-tag :type="levelColor(item.goods_level)" size="mini">
              {{ item.goods_level || 'N' }}
            </van-tag>
            <span class="prize-time">{{ formatTime(item.created_at) }}</span>
          </div>
          <div class="prize-source">
            {{ t('ddpPrizeList.source') }}：{{ item.box_name || t('ddpPrizeList.source_default') }}
          </div>
        </div>
        <div class="prize-status">
          <van-tag :type="statusType(item.status)" size="small">
            {{ statusText(item.status) }}
          </van-tag>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import api from '../../utils/api'
import { useI18n } from 'vue-i18n'

// $t 是模板全局属性，脚本段不可直接用（此前脚本内直接调用为未定义引用，触发即 ReferenceError）
const { t } = useI18n()

const prizeList = ref([])
const loading = ref(true)
const error = ref(false)
const placeholder = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="200"%3E%3Crect fill="%23eee" width="200" height="200"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="14" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EImage%3C/text%3E%3C/svg%3E'

const levelColor = (level) => {
  const map = { SSR: 'danger', SR: 'warning', R: 'primary', N: 'default' }
  return map[level] || 'default'
}

const statusType = (status) => {
  const map = { 0: 'default', 1: 'success', 2: 'warning', 3: 'danger' }
  return map[status] || 'default'
}

const statusText = (status) => {
  const map = { 0: 'ddpPrizeList.status_pending', 1: 'ddpPrizeList.status_shipped', 2: 'ddpPrizeList.status_processing', 3: 'ddpPrizeList.status_received' }
  return map[status] ? t(map[status]) : t('ddpPrizeList.status_unknown')
}

const formatTime = (ts) => {
  if (!ts) return ''
  const d = new Date(ts)
  if (isNaN(d.getTime())) return ts
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    const res = await api.get('/order/list', { params: { box_type: 3 } })
    prizeList.value = res.data?.list || res.data || []
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.ddp-prize {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 20px;
}

.skeleton-list { padding: 12px; }
.skeleton-row {
  display: flex;
  align-items: center;
  padding: 12px;
  margin-bottom: 8px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-md);
}
.skeleton-row .skeleton-img {
  width: 64px;
  height: 64px;
  border-radius: var(--radius-sm);
  margin-right: 12px;
  flex-shrink: 0;
}
.skeleton-text { flex: 1; }
.skeleton-line {
  height: 14px;
  margin-bottom: 8px;
  border-radius: var(--radius-xs);
}
.skeleton-line.short { width: 50%; }

.empty-tip {
  font-size: var(--fs-sm);
  color: var(--text-placeholder);
  margin-top: 8px;
}

.prize-list { padding: 12px; }
.prize-item {
  display: flex;
  align-items: center;
  padding: 12px;
  margin-bottom: 8px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-card);
}
.prize-img {
  width: 64px;
  height: 64px;
  border-radius: var(--radius-sm);
  object-fit: cover;
  margin-right: 12px;
  flex-shrink: 0;
}
.prize-info { flex: 1; min-width: 0; }
.prize-name {
  font-size: var(--fs-md);
  font-weight: var(--fw-medium);
  color: var(--text-primary);
  margin-bottom: 6px;
}
.prize-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}
.prize-time {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
}
.prize-source {
  font-size: var(--fs-xs);
  color: var(--text-secondary);
}
.prize-status { flex-shrink: 0; }
</style>
