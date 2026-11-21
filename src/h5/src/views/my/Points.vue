<!-- 原版页面路径: /pages/my/points/index -->
<template>
  <div class="points-page">
    <van-nav-bar :title="$t('my.points')" left-arrow @click-left="$router.back()" />

    <div class="points-header">
      <div class="points-amount">
        <span class="value">{{ totalPoints }}</span>
      </div>
      <div class="points-label">{{ $t('exchangeCenter.current_integral') }}</div>
      <div class="points-actions">
        <van-button size="small" round plain type="primary" @click="$router.push('/my/vip/pointsMall')">
          {{ $t('nav.points_mall') }}
        </van-button>
      </div>
    </div>

    <div class="log-section">
      <div class="section-title">{{ $t('balance.points_detail') }}</div>
      <div v-if="loading" class="skeleton-wrap">
        <div class="skeleton-line skeleton" v-for="i in 5" :key="i"></div>
      </div>
      <div v-else-if="!logList.length" class="empty-wrap">
        <van-empty :description="$t('InviteBalance.empty')" />
      </div>
      <div v-else class="log-list">
        <div class="log-item" v-for="item in logList" :key="item.id">
          <div class="log-left">
            <van-icon
              :name="item.amount > 0 ? 'add-o' : 'minus'"
              size="20"
              :color="item.amount > 0 ? '#07c160' : '#ee0a24'"
            />
          </div>
          <div class="log-info">
            <div class="log-title">{{ item.desc || $t('order.points_change') }}</div>
            <div class="log-time">{{ formatTime(item.create_time) }}</div>
          </div>
          <div class="log-amount" :class="{ minus: item.amount < 0 }">
            {{ item.amount > 0 ? '+' : '' }}{{ item.amount }}
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import originalApi from '../../utils/originalApi'

const loading = ref(true)
const logList = ref([])
const totalPoints = ref(0)

const formatTime = (ts) => {
  if (!ts) return ''
  const d = new Date(ts)
  if (isNaN(d.getTime())) return ts
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const loadData = async () => {
  loading.value = true
  try {
    const res = await originalApi.get('/member/money_log', { params: { type: 6 } })
    logList.value = res?.data?.list || res?.data || []
    totalPoints.value = res?.data?.total || 0
  } catch (e) {
    // handled by interceptor
  } finally {
    loading.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.points-page {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 20px;
}

.points-header {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 30px 20px;
  margin: 12px;
  background: linear-gradient(135deg, var(--brand-primary), #ff6b35);
  border-radius: var(--radius-lg);
  color: #fff;
}
.points-amount .value {
  font-size: 42px;
  font-weight: var(--fw-bold);
}
.points-label {
  font-size: var(--fs-sm);
  opacity: 0.9;
  margin: 4px 0 12px;
}
.points-actions .van-button {
  background: rgba(255, 255, 255, 0.2);
  border: 1px solid rgba(255, 255, 255, 0.5);
  color: #fff;
}

.log-section {
  margin: 0 12px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  padding: 16px;
}
.section-title {
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin-bottom: 12px;
}

.skeleton-wrap { padding: 8px 0; }
.skeleton-line {
  height: 14px;
  margin-bottom: 12px;
  border-radius: var(--radius-xs);
}

.log-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 0;
  border-bottom: 1px solid var(--divider);
}
.log-item:last-child { border-bottom: none; }
.log-left { flex-shrink: 0; }
.log-info { flex: 1; min-width: 0; }
.log-title {
  font-size: var(--fs-sm);
  font-weight: var(--fw-medium);
  color: var(--text-primary);
}
.log-time {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
  margin-top: 2px;
}
.log-amount {
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: #07c160;
}
.log-amount.minus {
  color: #ee0a24;
}
</style>
