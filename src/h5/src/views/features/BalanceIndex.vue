<template>
  <div class="balance-index">
    <van-nav-bar :title="$t('balanceIndex.title')" left-arrow @click-left="$router.back()" />

    <!-- 余额卡片 -->
    <div class="balance-card">
      <div class="label">{{ $t('balanceIndex.available_balance') }}</div>
      <div class="amount">{{ $formatCurrency(balance.balance || 0, { divideBy100: false }) }}</div>
      <div class="sub">
        <span>{{ $t('balanceIndex.freeze_label') }}: {{ $formatCurrency(balance.freeze_balance || 0, { divideBy100: false }) }}</span>
        <span>{{ $t('balanceIndex.integral_label') }}: {{ balance.integral || 0 }}</span>
      </div>
    </div>

    <!-- 累计数据 -->
    <div class="stats-card">
      <div class="stat-item">
        <div class="stat-value">{{ $formatCurrency(balance.total_recharge || 0, { divideBy100: false }) }}</div>
        <div class="stat-label">{{ $t('balanceIndex.total_recharge') }}</div>
      </div>
      <div class="stat-item">
        <div class="stat-value">{{ $formatCurrency(balance.total_consume || 0, { divideBy100: false }) }}</div>
        <div class="stat-label">{{ $t('balanceIndex.total_consume') }}</div>
      </div>
    </div>

    <!-- 操作按钮 -->
    <div class="action-bar">
      <van-button type="primary" round icon="gold-coin-o" @click="goRecharge">
        {{ $t('balanceIndex.recharge') }}
      </van-button>
      <van-button plain type="primary" round icon="cash-back-record-o" @click="goWithdraw">
        {{ $t('balanceIndex.withdraw') }}
      </van-button>
    </div>

    <!-- 余额变动记录 -->
    <div class="section-title-bar">
      <span class="section-title">{{ $t('balanceIndex.balance_records') }}</span>
    </div>

    <!-- 加载骨架 -->
    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-card" v-for="i in 5" :key="i">
        <div class="skeleton-line skeleton"></div>
        <div class="skeleton-line short skeleton"></div>
      </div>
    </div>

    <!-- 错误状态 -->
    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="$t('balanceIndex.loading_failed')">
        <van-button type="primary" round @click="loadData">{{ $t('balanceIndex.reload') }}</van-button>
      </van-empty>
    </div>

    <!-- 空状态 -->
    <van-empty v-else-if="!records.length" :description="$t('balanceIndex.empty_records')" />

    <!-- 记录列表 -->
    <div v-else class="record-list">
      <div class="record-item" v-for="item in records" :key="item.id">
        <div class="record-left">
          <div class="record-title">{{ item.title || item.remark || item.type_name }}</div>
          <div class="record-time">{{ item.created_at || item.create_time }}</div>
        </div>
        <div class="record-amount" :class="{ 'income': isIncome(item) }">
          {{ isIncome(item) ? '+' : '-' }}{{ $formatCurrency(Math.abs(item.amount || 0), { divideBy100: false }) }}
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
const balance = ref({})
const records = ref([])
const loading = ref(true)
const error = ref(false)

const isIncome = (item) => {
  const type = item.type || item.action_type
  return type === 'recharge' || type === 'income' || type === 1 || item.amount > 0
}

const goRecharge = () => {
  router.push('/recharge')
}

const goWithdraw = () => {
  router.push('/withdrawal')
}

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    const [balanceRes, recordRes] = await Promise.allSettled([
      api.get('/member/balance'),
      api.get('/member/balance_records', { params: { limit: 10 } })
    ])
    if (balanceRes.status === 'fulfilled') {
      balance.value = balanceRes.value.data || {}
    }
    if (recordRes.status === 'fulfilled') {
      records.value = recordRes.value.data?.list || recordRes.value.data || []
    }
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.balance-index {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 20px;
}

.balance-card {
  margin: 12px;
  padding: 24px 20px;
  background: var(--brand-gradient);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-brand);
  color: #fff;
  text-align: center;
}
.label {
  font-size: var(--fs-sm);
  opacity: 0.85;
}
.amount {
  font-size: var(--fs-5xl);
  font-weight: var(--fw-bold);
  margin: 8px 0;
}
.sub {
  display: flex;
  justify-content: center;
  gap: 20px;
  font-size: var(--fs-xs);
  opacity: 0.8;
}

.stats-card {
  display: flex;
  margin: 12px;
  padding: 16px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.stat-item {
  flex: 1;
  text-align: center;
}
.stat-value {
  font-size: var(--fs-xl);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
}
.stat-label {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
  margin-top: 4px;
}

.action-bar {
  display: flex;
  gap: 12px;
  padding: 0 12px;
  margin-bottom: 12px;
}
.action-bar .van-button {
  flex: 1;
}

.section-title-bar {
  padding: 12px 16px 8px;
}
.section-title {
  font-size: var(--fs-lg);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
}

.skeleton-wrap { padding: 0 12px; }
.skeleton-card {
  padding: 14px 16px;
  margin-bottom: 8px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-md);
}
.skeleton-line {
  height: 14px;
  margin-bottom: 6px;
  border-radius: var(--radius-xs);
}
.skeleton-line.short { width: 50%; }

.record-list { padding: 0 12px; }
.record-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 14px 16px;
  margin-bottom: 8px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-card);
}
.record-title {
  font-size: var(--fs-md);
  color: var(--text-primary);
  margin-bottom: 4px;
}
.record-time {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
}
.record-amount {
  font-size: var(--fs-lg);
  font-weight: var(--fw-bold);
  color: var(--danger);
}
.record-amount.income {
  color: var(--success);
}
</style>
