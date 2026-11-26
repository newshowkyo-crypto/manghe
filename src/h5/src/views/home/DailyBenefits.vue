<!-- 原版页面路径: /pages/home/dailyBenefits/index -->
<template>
  <div class="daily-benefits">
    <van-nav-bar :title="$t('dailyBenefits.title')" left-arrow @click-left="$router.back()" />

    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-card" v-for="i in 3" :key="i">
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
      <!-- 顶部统计 -->
      <div class="header-card">
        <div class="stat-item">
          <div class="stat-value">{{ dayMoney }}</div>
          <div class="stat-label">{{ $t('dailyBenefits.title') }}</div>
        </div>
        <div class="stat-item">
          <div class="stat-value">{{ remainTimes }}</div>
          <div class="stat-label">{{ $t('dailyBenefits.remaining') }}</div>
        </div>
      </div>

      <!-- Tab 切换 -->
      <van-tabs v-model:active="activeTab" sticky>
        <van-tab :title="$t('dailyBenefits.tab_prizes')" name="prizes" />
        <van-tab :title="$t('dailyBenefits.tab_records')" name="records" />
      </van-tabs>

      <!-- 奖品列表 -->
      <div v-if="activeTab === 'prizes'" class="prize-grid">
        <div class="prize-card" v-for="item in prizeList" :key="item.id">
          <img :src="item.image || placeholder" class="prize-img" />
          <div class="prize-name ellipsis">{{ item.name }}</div>
          <div class="prize-desc">{{ item.desc }}</div>
        </div>
        <van-empty v-if="!prizeList.length" :description="$t('warehouse.empty')" />
      </div>

      <!-- 抽奖记录 -->
      <div v-else class="record-list">
        <div class="record-item" v-for="item in recordList" :key="item.id">
          <van-icon name="gift-o" size="20" color="var(--brand-primary-text)" />
          <div class="record-info">
            <div class="record-name">{{ item.prize_name }}</div>
            <div class="record-time">{{ formatTime(item.create_time) }}</div>
          </div>
          <van-tag type="success" v-if="item.status === 1">{{ $t('codeBonus.already_sent') }}</van-tag>
          <van-tag type="warning" v-else>{{ $t('Feedback.status_pending') }}</van-tag>
        </div>
        <van-empty v-if="!recordList.length" :description="$t('InviteBalance.empty')" />
      </div>

      <!-- 抽奖按钮 -->
      <div class="draw-bar">
        <van-button
          type="primary"
          round
          block
          size="large"
          :disabled="remainTimes <= 0"
          @click="handleDraw"
        >
          {{ remainTimes > 0 ? $t('dailyBenefits.draw_btn') : $t('dailyBenefits.no_more_times') }}
        </van-button>
      </div>
    </template>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { showToast } from 'vant'
import originalApi from '../../utils/originalApi'

const { t } = useI18n()

const loading = ref(true)
const error = ref(false)
const activeTab = ref('prizes')
const dayMoney = ref(0)
const remainTimes = ref(0)
const prizeList = ref([])
const recordList = ref([])
const placeholder = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="200"%3E%3Crect fill="%23eee" width="200" height="200"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="14" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EImage%3C/text%3E%3C/svg%3E'

const formatTime = (ts) => {
  if (!ts) return ''
  const d = new Date(ts)
  if (isNaN(d.getTime())) return ts
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const handleDraw = async () => {
  try {
    const res = await originalApi.get('/member/get_day_money')
    showToast(t('dailyBenefits.draw_success'))
    await loadData()
  } catch (e) {
    // handled by interceptor
  }
}

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    const [moneyRes, tasksRes] = await Promise.all([
      originalApi.get('/member/get_day_money'),
      originalApi.get('/common/get_user_tasks')
    ])
    dayMoney.value = moneyRes?.data?.day_money || 0
    remainTimes.value = moneyRes?.data?.remain_times || 0
    prizeList.value = moneyRes?.data?.prize_list || []
    recordList.value = tasksRes?.data?.list || []
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.daily-benefits {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 80px;
}

.skeleton-wrap { padding: 12px; }
.skeleton-card {
  padding: 16px;
  margin-bottom: 10px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
}
.skeleton-line {
  height: 14px;
  margin-bottom: 8px;
  border-radius: var(--radius-xs);
}
.skeleton-line.short { width: 50%; }

.header-card {
  display: flex;
  justify-content: space-around;
  margin: 12px;
  padding: 20px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.stat-item { text-align: center; }
.stat-value {
  font-size: var(--fs-2xl);
  font-weight: var(--fw-bold);
  color: var(--brand-primary-text);
}
.stat-label {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
  margin-top: 4px;
}

.prize-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
  padding: 12px;
}
.prize-card {
  background: var(--bg-card-solid);
  border-radius: var(--radius-md);
  padding: 10px;
  text-align: center;
}
.prize-img {
  width: 100%;
  height: 80px;
  object-fit: cover;
  border-radius: var(--radius-sm);
}
.prize-name {
  font-size: var(--fs-sm);
  font-weight: var(--fw-medium);
  margin-top: 6px;
}
.prize-desc {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
  margin-top: 2px;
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

.draw-bar {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  padding: 12px 16px;
  background: var(--bg-card-solid);
  box-shadow: 0 -2px 10px rgba(0,0,0,0.05);
}
</style>
