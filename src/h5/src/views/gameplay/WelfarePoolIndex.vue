<template>
  <div class="welfare-pool">
    <van-nav-bar :title="$t('welfarePoolIndex.title')" left-arrow @click-left="$router.back()" />

    <!-- 活动规则 -->
    <div class="rule-card">
      <div class="rule-title">
        <van-icon name="info-o" size="16" color="var(--brand-primary-text)" />
        <span>{{ $t('welfarePoolIndex.rule_title') }}</span>
      </div>
      <ul class="rule-list">
        <li>{{ $t('welfarePoolIndex.rule_1') }}</li>
        <li>{{ $t('welfarePoolIndex.rule_2') }}</li>
        <li>{{ $t('welfarePoolIndex.rule_3') }}</li>
        <li>{{ $t('welfarePoolIndex.rule_4', { count: poolConfig.max_join ?? 1 }) }}</li>
      </ul>
    </div>

    <!-- 加载骨架 -->
    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-card" v-for="i in 3" :key="i">
        <div class="skeleton-line skeleton"></div>
        <div class="skeleton-line short skeleton"></div>
        <div class="skeleton-progress skeleton"></div>
      </div>
    </div>

    <!-- 错误 -->
    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="$t('welfarePoolIndex.load_failed')">
        <van-button type="primary" round @click="loadData">{{ $t('welfarePoolIndex.reload') }}</van-button>
      </van-empty>
    </div>

    <!-- 空状态 -->
    <van-empty v-else-if="!poolList.length" :description="$t('welfarePoolIndex.empty')" />

    <!-- 福利池列表 -->
    <div v-else class="pool-list">
      <div
        class="pool-card"
        v-for="pool in poolList"
        :key="pool.id"
        @click="goDetail(pool.id)"
      >
        <div class="pool-header">
          <div class="pool-title">
            <van-icon name="gift-o" size="18" color="var(--brand-primary-text)" />
            <span class="pool-name ellipsis">{{ pool.name }}</span>
          </div>
          <van-tag :type="pool.remain_quota > 0 ? 'primary' : 'default'" size="small">
            {{ pool.remain_quota > 0 ? $t('welfarePoolIndex.status_ongoing') : $t('welfarePoolIndex.status_full') }}
          </van-tag>
        </div>

        <div class="pool-amount">
          <div class="amount-label">{{ $t('welfarePoolIndex.pool_amount') }}</div>
          <div class="amount-value">{{ $formatCurrency(pool.amount ?? 0, { divideBy100: false }) }}</div>
        </div>

        <div class="pool-meta">
          <span class="meta-item">
            <van-icon name="friends-o" size="13" />
            {{ $t('welfarePoolIndex.joined_template', { joined: pool.joined_count ?? 0, max: pool.max_count ?? 0 }) }}
          </span>
          <span class="meta-item">
            <van-icon name="clock-o" size="13" />
            {{ $t('welfarePoolIndex.remain_quota', { count: pool.remain_quota ?? 0 }) }}
          </span>
        </div>

        <!-- 参与进度条 -->
        <div class="progress-wrap">
          <div class="progress-bar">
            <div
              class="progress-fill"
              :style="{ width: getProgress(pool) + '%' }"
            ></div>
          </div>
          <span class="progress-text">{{ getProgress(pool) }}%</span>
        </div>

        <div class="pool-footer">
          <span class="join-condition" v-if="pool.condition">
            {{ $t('welfarePoolIndex.condition_label', { condition: pool.condition }) }}
          </span>
          <van-button
            size="mini"
            type="primary"
            round
            :disabled="pool.remain_quota <= 0"
            @click.stop="goDetail(pool.id)"
          >
            {{ pool.remain_quota > 0 ? $t('welfarePoolIndex.join_now') : $t('welfarePoolIndex.full') }}
          </van-button>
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
const poolList = ref([])
const poolConfig = ref({})
const loading = ref(true)
const error = ref(false)

const getProgress = (pool) => {
  const max = pool.max_count ?? 0
  if (!max) return 0
  return Math.min(Math.round(((pool.joined_count ?? 0) / max) * 100), 100)
}

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    // 原版契约：/api/welfare_pool/list 和 /api/common/get_blind_box_by_type?type=7
    const [configRes, listRes] = await Promise.allSettled([
      api.get('/welfare_pool/list'),
      api.get('/common/get_blind_box_by_type', { params: { type: 7 } })
    ])
    if (configRes.status === 'fulfilled') {
      poolConfig.value = configRes.value.data?.config || {}
      poolList.value = configRes.value.data?.list || configRes.value.data || []
    }
    if (listRes.status === 'fulfilled' && !poolList.value.length) {
      poolList.value = listRes.value.data?.list || listRes.value.data || []
    }
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

const goDetail = (id) => {
  router.push(`/welfare-pool/${id}`)
}

onMounted(loadData)
</script>

<style scoped>
.welfare-pool {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 20px;
}

.rule-card {
  margin: 12px;
  padding: 14px 16px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.rule-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin-bottom: 10px;
}
.rule-list {
  margin: 0;
  padding-left: 16px;
  font-size: var(--fs-xs);
  color: var(--text-secondary);
  line-height: 1.8;
}

.skeleton-wrap { padding: 0 12px; }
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
.skeleton-progress {
  height: 8px;
  border-radius: var(--radius-full);
  margin-top: 12px;
}

.pool-list { padding: 0 12px; }
.pool-card {
  padding: 14px 16px;
  margin-bottom: 10px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  transition: transform 0.2s;
}
.pool-card:active { transform: scale(0.98); }
.pool-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 10px;
}
.pool-title {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1;
  min-width: 0;
}
.pool-name {
  font-size: var(--fs-lg);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
}
.pool-amount {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 10px;
}
.amount-label {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
}
.amount-value {
  font-size: var(--fs-3xl);
  font-weight: var(--fw-bold);
  color: var(--brand-primary-text);
}
.pool-meta {
  display: flex;
  gap: 16px;
  margin-bottom: 10px;
}
.meta-item {
  display: flex;
  align-items: center;
  gap: 3px;
  font-size: var(--fs-xs);
  color: var(--text-secondary);
}
.progress-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
}
.progress-bar {
  flex: 1;
  height: 8px;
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
.pool-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-top: 10px;
  border-top: 1px solid var(--divider);
}
.join-condition {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  margin-right: 8px;
}
</style>
