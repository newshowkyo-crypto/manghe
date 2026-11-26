<!-- 原版页面路径: /pages/warehouse/transferLog -->
<template>
  <div class="transfer-log">
    <van-nav-bar :title="$t('transferLog.title')" left-arrow @click-left="$router.back()" />

    <van-tabs v-model:active="activeTab" sticky>
      <van-tab :title="$t('transferLog.tab_all')" name="all" />
      <van-tab :title="$t('transferLog.tab_sent')" name="sent" />
      <van-tab :title="$t('transferLog.tab_received')" name="received" />
    </van-tabs>

    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-card" v-for="i in 4" :key="i">
        <div class="skeleton-line skeleton"></div>
        <div class="skeleton-line short skeleton"></div>
      </div>
    </div>

    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="$t('balanceIndex.loading_failed')">
        <van-button type="primary" round @click="loadData">{{ $t('addressIndex.reload') }}</van-button>
      </van-empty>
    </div>

    <van-empty v-else-if="!filteredList.length" :description="$t('InviteBalance.empty')" />

    <div v-else class="log-list">
      <div class="log-item" v-for="item in filteredList" :key="item.id">
        <div class="log-header">
          <img :src="item.prize_image || placeholder" class="prize-img" />
          <div class="log-info">
            <div class="prize-name ellipsis">{{ item.prize_name }}</div>
            <div class="prize-value">
              {{ $t('transferLog.value_label', { amount: item.value || 0 }) }}
            </div>
          </div>
          <van-tag :type="item.type === 0 ? 'primary' : 'success'">
            {{ item.type === 0 ? $t('warehouse.transfer') : $t('TransferLog.received') }}
          </van-tag>
        </div>
        <div class="log-body">
          <div class="log-row" v-if="item.reason">
            <span class="label">{{ $t('transferLog.reason_label') }}</span>
            <span class="value">{{ item.reason }}</span>
          </div>
          <div class="log-row" v-if="item.audit_remark">
            <span class="label">{{ $t('transferLog.audit_remark_label') }}</span>
            <span class="value">{{ item.audit_remark }}</span>
          </div>
          <div class="log-row" v-if="item.audit_time">
            <span class="label">{{ $t('transferLog.audit_time_label', { time: formatTime(item.audit_time) }) }}</span>
          </div>
          <div class="log-row">
            <span class="label">{{ $t('TransferLog.transfer_time') }}</span>
            <span class="value">{{ formatTime(item.create_time) }}</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import originalApi from '../../utils/originalApi'

const loading = ref(true)
const error = ref(false)
const activeTab = ref('all')
const logList = ref([])
const placeholder = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="200"%3E%3Crect fill="%23eee" width="200" height="200"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="14" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EImage%3C/text%3E%3C/svg%3E'

const filteredList = computed(() => {
  if (activeTab.value === 'all') return logList.value
  if (activeTab.value === 'sent') return logList.value.filter(i => i.type === 0)
  if (activeTab.value === 'received') return logList.value.filter(i => i.type === 1)
  return logList.value
})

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
    const res = await originalApi.get('/order/prize_give_log', {
      params: { page: 1, type: 0 }
    })
    logList.value = res?.data?.list || res?.data || []
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.transfer-log {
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

.log-list { padding: 0 12px; }
.log-item {
  padding: 14px 16px;
  margin-bottom: 10px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.log-header {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--divider);
}
.prize-img {
  width: 50px;
  height: 50px;
  border-radius: var(--radius-sm);
  object-fit: cover;
}
.log-info { flex: 1; min-width: 0; }
.prize-name {
  font-size: var(--fs-sm);
  font-weight: var(--fw-medium);
  color: var(--text-primary);
  margin-bottom: 4px;
}
.prize-value {
  font-size: var(--fs-xs);
  color: var(--brand-primary-text);
}
.log-body { }
.log-row {
  display: flex;
  justify-content: space-between;
  padding: 4px 0;
  font-size: var(--fs-xs);
}
.label {
  color: var(--text-placeholder);
  flex-shrink: 0;
  margin-right: 12px;
}
.value {
  color: var(--text-primary);
  text-align: right;
  word-break: break-all;
}
</style>
