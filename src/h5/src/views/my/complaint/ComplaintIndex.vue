<!-- 原版页面路径: /pages/my/complaint/index -->
<template>
  <div class="complaint-index">
    <van-nav-bar :title="$t('complaint.title')" left-arrow @click-left="$router.back()" />

    <van-tabs v-model:active="activeTab" sticky>
      <van-tab :title="$t('complaint.tab_all')" name="all" />
      <van-tab :title="$t('complaint.tab_processing')" name="processing" />
      <van-tab :title="$t('complaint.tab_completed')" name="completed" />
    </van-tabs>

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

    <van-empty v-else-if="!filteredList.length" :description="$t('complaint.empty_text')" />

    <div v-else class="list-container">
      <div
        class="complaint-card"
        v-for="item in filteredList"
        :key="item.id"
        @click="goDetail(item.id)"
      >
        <div class="card-header">
          <span class="order-no">{{ $t('complaint.order_label', { order_no: item.order_no }) }}</span>
          <van-tag :type="statusType(item.status)">{{ statusText(item.status) }}</van-tag>
        </div>
        <div class="card-body">
          <div class="info-row">
            <span class="label">{{ $t('complaint.type_label') }}</span>
            <span class="value">{{ item.type_name || item.type }}</span>
          </div>
          <div class="info-row">
            <span class="label">{{ $t('complaint.amount_label') }}</span>
            <span class="value">{{ $formatCurrency(item.amount, { divideBy100: false }) }}</span>
          </div>
          <div class="info-row">
            <span class="label">{{ $t('complaint.submit_time_label') }}</span>
            <span class="value">{{ formatTime(item.create_time) }}</span>
          </div>
        </div>
        <div class="card-footer">
          <van-button size="mini" plain type="primary" round @click.stop="goDetail(item.id)">
            {{ $t('complaint.view_detail') }}
          </van-button>
        </div>
      </div>

      <van-button
        class="apply-btn"
        type="primary"
        round
        block
        @click="$router.push('/my/complaint/submit')"
      >
        {{ $t('complaint.apply_btn') }}
      </van-button>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import originalApi from '../../../utils/originalApi'

const { t } = useI18n()

const router = useRouter()
const loading = ref(true)
const error = ref(false)
const activeTab = ref('all')
const list = ref([])

const filteredList = computed(() => {
  if (activeTab.value === 'all') return list.value
  if (activeTab.value === 'processing') return list.value.filter(i => i.status === 0 || i.status === 1)
  if (activeTab.value === 'completed') return list.value.filter(i => i.status === 2 || i.status === 3)
  return list.value
})

const statusType = (status) => {
  const map = { 0: 'warning', 1: 'primary', 2: 'success', 3: 'default' }
  return map[status] || 'default'
}
const statusText = (status) => {
  const map = { 0: t('complaint.status_pending'), 1: t('complaint.status_processing'), 2: t('complaint.status_completed'), 3: t('complaint.status_rejected') }
  return map[status] || t('complaint.status_unknown')
}

const formatTime = (ts) => {
  if (!ts) return ''
  const d = new Date(ts)
  if (isNaN(d.getTime())) return ts
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const goDetail = (id) => {
  router.push(`/my/complaint/detail?id=${id}`)
}

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    const res = await originalApi.get('/complaint_api/my_list', {
      params: { page: 1, limit: 20 }
    })
    list.value = res?.data?.list || res?.data || []
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.complaint-index {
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

.list-container { padding: 12px; }
.complaint-card {
  padding: 14px 16px;
  margin-bottom: 10px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 10px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--divider);
}
.order-no {
  font-size: var(--fs-sm);
  font-weight: var(--fw-medium);
  color: var(--text-primary);
}
.card-body { margin-bottom: 10px; }
.info-row {
  display: flex;
  justify-content: space-between;
  padding: 4px 0;
}
.label {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
}
.value {
  font-size: var(--fs-xs);
  color: var(--text-primary);
}
.card-footer {
  display: flex;
  justify-content: flex-end;
  padding-top: 8px;
  border-top: 1px solid var(--divider);
}
.apply-btn {
  margin-top: 16px;
}
</style>
