<template>
  <div class="welfare-detail">
    <van-nav-bar :title="$t('welfarePoolDetail.title')" left-arrow @click-left="$router.back()" />

    <!-- 加载骨架 -->
    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-img skeleton"></div>
      <div class="skeleton-line skeleton"></div>
      <div class="skeleton-line short skeleton"></div>
      <div class="skeleton-row" v-for="i in 3" :key="i">
        <div class="skeleton-img-sm skeleton"></div>
        <div class="skeleton-text">
          <div class="skeleton-line skeleton"></div>
        </div>
      </div>
    </div>

    <!-- 错误 -->
    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="$t('welfarePoolDetail.load_failed')">
        <van-button type="primary" round @click="loadData">{{ $t('welfarePoolDetail.reload') }}</van-button>
      </van-empty>
    </div>

    <template v-else-if="pool">
      <!-- 奖池详情 -->
      <div class="hero-card">
        <img :src="pool.cover_image || placeholder" class="hero-cover" />
        <div class="hero-overlay">
          <div class="hero-title">{{ pool.name }}</div>
          <div class="hero-amount">
            <span class="amount-label">{{ $t('welfarePoolDetail.pool_amount') }}</span>
            <span class="amount-value">{{ $formatCurrency(pool.amount ?? 0, { divideBy100: false }) }}</span>
          </div>
          <div class="hero-meta">
            <span>{{ $t('welfarePoolDetail.joined_count', { count: pool.joined_count ?? 0 }) }}</span>
            <span class="dot">·</span>
            <span>{{ $t('welfarePoolDetail.remain_quota', { count: pool.remain_quota ?? 0 }) }}</span>
          </div>
        </div>
      </div>

      <!-- 参与条件 -->
      <div class="section-card">
        <div class="section-title">{{ $t('welfarePoolDetail.condition_title') }}</div>
        <div class="section-content">
          <div class="condition-item" v-if="pool.condition">
            <van-icon name="flag-o" size="14" color="var(--brand-primary-text)" />
            <span>{{ pool.condition }}</span>
          </div>
          <div class="condition-item">
            <van-icon name="clock-o" size="14" color="var(--brand-primary-text)" />
            <span>{{ $t('welfarePoolDetail.open_time_label', { time: pool.open_time ? formatTime(pool.open_time) : $t('welfarePoolDetail.open_time_pending') }) }}</span>
          </div>
        </div>
      </div>

      <!-- 奖品列表 -->
      <div class="section-card">
        <div class="section-title">{{ $t('welfarePoolDetail.prize_list_title') }}</div>
        <div class="prize-grid">
          <div class="prize-item" v-for="g in prizeList" :key="g.id">
            <img :src="g.goods_image || placeholder" class="prize-img" />
            <div class="prize-name ellipsis">{{ g.goods_name }}</div>
            <van-tag :type="levelColor(g.goods_level)" size="mini">
              {{ g.goods_level || 'N' }}
            </van-tag>
          </div>
        </div>
        <van-empty v-if="!prizeList.length" :description="$t('welfarePoolDetail.prize_empty')" style="padding: 16px 0" />
      </div>

      <!-- 我的参与记录 -->
      <div class="section-card">
        <div class="section-title">{{ $t('welfarePoolDetail.my_records_title') }}</div>
        <div class="record-list">
          <div class="record-item" v-for="r in myRecords" :key="r.id">
            <div class="record-info">
              <div class="record-time">{{ formatTime(r.created_at) }}</div>
              <div class="record-status">
                <van-tag :type="statusType(r.status)" size="small">{{ statusText(r.status) }}</van-tag>
              </div>
            </div>
            <div class="record-prize" v-if="r.goods_name">
              {{ r.goods_name }}
            </div>
          </div>
          <van-empty v-if="!myRecords.length" :description="$t('welfarePoolDetail.records_empty')" style="padding: 16px 0" />
        </div>
      </div>

      <!-- 底部操作栏 -->
      <div class="action-bar">
        <div class="quota-info">
          {{ $t('welfarePoolDetail.remain_quota_label') }} <strong>{{ pool.remain_quota ?? 0 }}</strong>
        </div>
        <van-button
          type="primary"
          round
          block
          :disabled="!pool.participation_available || pool.remain_quota <= 0"
          :loading="submitting"
          @click="handleJoin"
        >
          {{ !pool.participation_available?$t('common.feature_unavailable'):(pool.remain_quota > 0 ? $t('welfarePoolDetail.join_now') : $t('welfarePoolDetail.full')) }}
        </van-button>
      </div>
    </template>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { showToast, showConfirmDialog } from 'vant'
import api, { userFacingMsg } from '../../utils/api'
import {useI18n} from 'vue-i18n'
const {t:$t}=useI18n()

const route = useRoute()
const router = useRouter()

const pool = ref(null)
const prizeList = ref([])
const myRecords = ref([])
const loading = ref(true)
const error = ref(false)
const submitting = ref(false)
const placeholder = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="200"%3E%3Crect fill="%23eee" width="200" height="200"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="14" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EImage%3C/text%3E%3C/svg%3E'

const levelColor = (level) => {
  const map = { SSR: 'danger', SR: 'warning', R: 'primary', N: 'default' }
  return map[level] || 'default'
}

const statusType = (status) => {
  const map = { 0: 'default', 1: 'success', 2: 'warning' }
  return map[status] || 'default'
}

const statusText = (status) => {
  const map = { 0: $t('welfarePoolDetail.status_pending'), 1: $t('welfarePoolDetail.status_won'), 2: $t('welfarePoolDetail.status_not_won') }
  return map[status] || $t('welfarePoolDetail.status_unknown')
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
    const res = await api.get('/welfare_pool/detail',{params:{id:Number(route.params.id)}})
    if(res.code!==200 || !res.data)throw Error('Pool detail failed')
    pool.value = res.data
    prizeList.value = res.data?.goods || res.data?.prizes || []
    myRecords.value = res.data?.my_records || res.data?.records || []
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

const handleJoin = async () => {
  try {
    await showConfirmDialog({
      title: $t('welfarePoolDetail.confirm_join'),
      message: $t('welfarePoolDetail.confirm_join_message', { name: pool.value.name }),
    })
  } catch {
    return
  }

  submitting.value = true
  try {
    const res = await api.post('/welfare_pool/join', {
      pool_id: Number(route.params.id),
      num: 1,
      request_id: crypto.randomUUID(),
    })
    if (res.code === 200) {
      showToast($t('welfarePoolDetail.join_success'))
      loadData()
    } else {
      showToast(userFacingMsg(res.msg, 'welfarePoolDetail.join_fail'))
    }
  } catch (e) {
    // 拦截器已处理
  } finally {
    submitting.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.welfare-detail {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 80px;
}

.skeleton-wrap { padding: 16px; }
.skeleton-img {
  width: 100%;
  height: 160px;
  border-radius: var(--radius-lg);
  margin-bottom: 12px;
}
.skeleton-img-sm {
  width: 56px;
  height: 56px;
  border-radius: var(--radius-sm);
  margin-right: 12px;
  flex-shrink: 0;
}
.skeleton-line {
  height: 14px;
  margin-bottom: 8px;
  border-radius: var(--radius-xs);
}
.skeleton-line.short { width: 50%; }
.skeleton-row {
  display: flex;
  align-items: center;
  padding: 10px 0;
  border-bottom: 1px solid var(--divider);
}
.skeleton-text { flex: 1; }

.hero-card {
  position: relative;
  margin-bottom: 12px;
}
.hero-cover {
  width: 100%;
  height: 180px;
  object-fit: cover;
}
.hero-overlay {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  padding: 20px 16px 14px;
  background: linear-gradient(transparent, rgba(0, 0, 0, 0.75));
  color: #fff;
}
.hero-title {
  font-size: var(--fs-xl);
  font-weight: var(--fw-bold);
  margin-bottom: 6px;
}
.hero-amount {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 6px;
}
.amount-label {
  font-size: var(--fs-xs);
  color: rgba(255, 255, 255, 0.8);
}
.amount-value {
  font-size: var(--fs-3xl);
  font-weight: var(--fw-bold);
  color: #FFE082;
}
.hero-meta {
  font-size: var(--fs-xs);
  color: rgba(255, 255, 255, 0.85);
}
.dot { margin: 0 4px; }

.section-card {
  margin: 0 12px 12px;
  padding: 14px 16px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.section-title {
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin-bottom: 10px;
}
.condition-item {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--fs-sm);
  color: var(--text-secondary);
  margin-bottom: 8px;
}
.condition-item:last-child { margin-bottom: 0; }

.prize-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}
.prize-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 8px;
  background: var(--bg-subtle);
  border-radius: var(--radius-md);
}
.prize-img {
  width: 64px;
  height: 64px;
  border-radius: var(--radius-sm);
  object-fit: cover;
  margin-bottom: 6px;
}
.prize-name {
  font-size: var(--fs-xs);
  color: var(--text-primary);
  text-align: center;
  margin-bottom: 4px;
  width: 100%;
}

.record-list { display: flex; flex-direction: column; }
.record-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 0;
  border-bottom: 1px solid var(--divider);
}
.record-item:last-child { border-bottom: none; }
.record-info {
  display: flex;
  align-items: center;
  gap: 12px;
}
.record-time {
  font-size: var(--fs-sm);
  color: var(--text-secondary);
}
.record-prize {
  font-size: var(--fs-sm);
  color: var(--brand-primary-text);
  font-weight: var(--fw-medium);
}

.action-bar {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  max-width: 500px;
  margin: 0 auto;
  padding: 10px 15px;
  background: var(--bg-card-solid);
  border-top: 1px solid var(--border-color);
  display: flex;
  align-items: center;
  gap: 12px;
  padding-bottom: calc(10px + env(safe-area-inset-bottom));
}
.quota-info {
  font-size: var(--fs-sm);
  color: var(--text-secondary);
  flex-shrink: 0;
}
.quota-info strong {
  color: var(--brand-primary-text);
  font-size: var(--fs-lg);
}
.action-bar .van-button { flex: 1; }
</style>
