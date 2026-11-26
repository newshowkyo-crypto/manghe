<!-- 原版页面路径: /pages/home/weekLimit/index -->
<template>
  <div class="week-limit">
    <van-nav-bar :title="$t('weekLimit.title')" left-arrow @click-left="$router.back()" />

    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-card" v-for="i in 3" :key="i">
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
      <!-- 倒计时 -->
      <div class="countdown-card" v-if="countdown">
        <van-icon name="clock-o" size="16" color="var(--brand-primary-text)" />
        <span class="countdown-label">{{ $t('weekLimit.countdown_label') }}</span>
        <span class="countdown-time">{{ countdown }}</span>
      </div>

      <!-- Tab 切换 -->
      <van-tabs v-model:active="activeTab" sticky>
        <van-tab :title="$t('weekLimit.tab_prizes')" name="prizes" />
        <van-tab :title="$t('weekLimit.tab_records')" name="records" />
      </van-tabs>

      <!-- 商品列表 -->
      <div v-if="activeTab === 'prizes'" class="goods-list">
        <div class="goods-card" v-for="item in goodsList" :key="item.id" @click="goDetail(item.id)">
          <img :src="item.image || placeholder" class="goods-img" />
          <div class="goods-info">
            <div class="goods-name ellipsis">{{ item.name }}</div>
            <div class="goods-meta">
              <span class="price">{{ $formatCurrency(item.price, { divideBy100: false }) }}</span>
              <span class="limit-tag">
                {{ $t('weekLimit.limit_template', { count: item.limit_count || 1 }) }}
              </span>
            </div>
            <div class="goods-desc">{{ item.desc }}</div>
          </div>
        </div>
        <van-empty v-if="!goodsList.length" :description="$t('advanced.no_goods')" />
      </div>

      <!-- 抽奖记录 -->
      <div v-else class="record-list">
        <div class="record-item" v-for="item in recordList" :key="item.id">
          <van-icon name="gift-o" size="20" color="var(--brand-primary-text)" />
          <div class="record-info">
            <div class="record-name">{{ item.prize_name }}</div>
            <div class="record-time">{{ formatTime(item.create_time) }}</div>
          </div>
        </div>
        <van-empty v-if="!recordList.length" :description="$t('InviteBalance.empty')" />
      </div>
    </template>
  </div>
</template>

<script setup>
import { ref, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import originalApi from '../../utils/originalApi'

const router = useRouter()
const loading = ref(true)
const error = ref(false)
const activeTab = ref('prizes')
const countdown = ref('')
const goodsList = ref([])
const recordList = ref([])
const placeholder = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="200"%3E%3Crect fill="%23eee" width="200" height="200"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="14" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EImage%3C/text%3E%3C/svg%3E'
let timer = null

const formatTime = (ts) => {
  if (!ts) return ''
  const d = new Date(ts)
  if (isNaN(d.getTime())) return ts
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const updateCountdown = () => {
  // 计算到本周日 23:59:59 的剩余时间
  const now = new Date()
  const end = new Date(now)
  end.setDate(now.getDate() + (7 - now.getDay()) % 7)
  end.setHours(23, 59, 59, 999)
  const diff = end - now
  if (diff <= 0) {
    countdown.value = '00:00:00'
    return
  }
  const h = Math.floor(diff / 3600000)
  const m = Math.floor((diff % 3600000) / 60000)
  const s = Math.floor((diff % 60000) / 1000)
  countdown.value = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

const goDetail = (id) => {
  router.push(`/box/${id}`)
}

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    const weekDay = new Date().getDay()
    const [btnRes, listRes] = await Promise.all([
      originalApi.get('/common/get_front_buttons', { params: { scene: 'week_limit_action' } }),
      originalApi.get('/common/get_present_list', { params: { week_day: weekDay } })
    ])
    goodsList.value = listRes?.data?.list || listRes?.data || []
    recordList.value = btnRes?.data?.record_list || []
    updateCountdown()
    timer = setInterval(updateCountdown, 1000)
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(loadData)

onUnmounted(() => {
  if (timer) clearInterval(timer)
})
</script>

<style scoped>
.week-limit {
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

.countdown-card {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin: 12px;
  padding: 12px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-card);
}
.countdown-label {
  font-size: var(--fs-sm);
  color: var(--text-secondary);
}
.countdown-time {
  font-size: var(--fs-lg);
  font-weight: var(--fw-bold);
  color: var(--brand-primary-text);
  font-variant-numeric: tabular-nums;
}

.goods-list { padding: 0 12px; }
.goods-card {
  display: flex;
  padding: 12px;
  margin-bottom: 10px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  transition: transform 0.2s;
}
.goods-card:active { transform: scale(0.98); }
.goods-img {
  width: 100px;
  height: 100px;
  border-radius: var(--radius-md);
  object-fit: cover;
  margin-right: 12px;
  flex-shrink: 0;
}
.goods-info { flex: 1; min-width: 0; }
.goods-name {
  font-size: var(--fs-lg);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin-bottom: 6px;
}
.goods-meta {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 6px;
}
.price {
  color: var(--brand-primary-text);
  font-size: var(--fs-lg);
  font-weight: var(--fw-bold);
}
.limit-tag {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
  background: var(--bg-muted);
  padding: 2px 6px;
  border-radius: var(--radius-xs);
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
