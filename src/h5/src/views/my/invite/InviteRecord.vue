<!-- 原版页面路径: /pages/my/invite/record -->
<template>
  <div class="invite-record">
    <van-nav-bar :title="$t('InviteRecord.title')" left-arrow @click-left="$router.back()" />

    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-card" v-for="i in 4" :key="i">
        <div class="skeleton-line skeleton"></div>
        <div class="skeleton-line short skeleton"></div>
      </div>
    </div>

    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="$t('InviteRecord.loading_failed')">
        <van-button type="primary" round @click="loadData">{{ $t('InviteRecord.reload') }}</van-button>
      </van-empty>
    </div>

    <van-empty v-else-if="!recordList.length" :description="$t('InviteRecord.empty')" />

    <div v-else class="record-list">
      <div class="record-item" v-for="item in recordList" :key="item.id">
        <van-image round width="44" height="44" :src="item.avatar || defaultAvatar" />
        <div class="record-info">
          <div class="record-name">{{ item.nickname || item.mobile }}</div>
          <div class="record-time">{{ formatTime(item.create_time) }}</div>
        </div>
        <div class="record-status">
          <van-tag v-if="item.status === 1" type="success">{{ $t('InviteRecord.registered') }}</van-tag>
          <van-tag v-else type="warning">{{ $t('InviteRecord.pending') }}</van-tag>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import originalApi from '../../../utils/originalApi'

const loading = ref(true)
const error = ref(false)
const recordList = ref([])
const defaultAvatar = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="60" height="60"%3E%3Crect fill="%23eee" width="60" height="60"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="10" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EU%3C/text%3E%3C/svg%3E'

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
    const res = await originalApi.get('/member/withdrawal_log', { params: { page: 1 } })
    recordList.value = res?.data?.list || res?.data || []
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.invite-record {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 20px;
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

.record-list { padding: 0 12px; }
.record-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px;
  margin-bottom: 8px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-md);
}
.record-info { flex: 1; min-width: 0; }
.record-name {
  font-size: var(--fs-md);
  font-weight: var(--fw-medium);
  color: var(--text-primary);
}
.record-time {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
  margin-top: 4px;
}
</style>
