<template>
  <div class="receipt-index">
    <van-nav-bar :title="t('receiptIndex.title')" left-arrow @click-left="$router.back()" />

    <!-- 筛选 Tab -->
    <van-tabs v-model:active="activeTab" sticky @change="onTabChange">
      <van-tab
        v-for="tab in tabs"
        :key="tab.key"
        :title="t(tab.nameKey)"
        :name="tab.key"
      />
    </van-tabs>

    <!-- 加载骨架 -->
    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-card" v-for="i in 4" :key="i">
        <div class="skeleton-img skeleton"></div>
        <div class="skeleton-line skeleton"></div>
        <div class="skeleton-line short skeleton"></div>
      </div>
    </div>

    <!-- 错误状态 -->
    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="t('receiptIndex.load_failed')">
        <van-button type="primary" round @click="loadData">{{ t('receiptIndex.reload') }}</van-button>
      </van-empty>
    </div>

    <!-- 空状态 -->
    <van-empty v-else-if="!receiptList.length" :description="t('receiptIndex.empty')" />

    <!-- 收货列表 -->
    <div v-else class="receipt-list">
      <div
        class="receipt-card"
        v-for="item in receiptList"
        :key="item.id"
      >
        <div class="receipt-header">
          <div class="receipt-no">{{ t('receiptIndex.order_no') }}: {{ item.order_no }}</div>
          <van-tag :type="logisticsStatusType(item.logistics_status)" size="small">
            {{ logisticsStatusText(item.logistics_status) }}
          </van-tag>
        </div>

        <div class="receipt-body">
          <img
            :src="item.goods_image || item.prize_image || placeholder"
            class="receipt-img"
          />
          <div class="receipt-info">
            <div class="receipt-name ellipsis-2">{{ item.goods_name || item.prize_name }}</div>
            <div class="receipt-time">
              {{ t('receiptIndex.receipt_time') }}: {{ item.receipt_time || item.created_at || t('receiptIndex.pending_shipment') }}
            </div>
          </div>
        </div>

        <div class="receipt-footer">
          <van-button
            v-if="item.logistics_status === 'shipped'"
            size="mini"
            plain
            type="primary"
            icon="logistics"
            round
            @click="viewLogistics(item)"
          >
            {{ t('receiptIndex.view_logistics') }}
          </van-button>
          <van-button
            v-if="item.logistics_status === 'shipped'"
            size="mini"
            type="primary"
            round
            @click="handleConfirmReceipt(item)"
          >
            {{ t('receiptIndex.confirm_receipt') }}
          </van-button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { showToast, showConfirmDialog, showLoadingToast, closeToast } from 'vant'
import api from '../../utils/api'
import { useI18n } from 'vue-i18n'

// $t 是模板全局属性，脚本段不可直接用（此前脚本内直接调用为未定义引用，触发即 ReferenceError）
const { t } = useI18n()

const loading = ref(true)
const error = ref(false)
const activeTab = ref('all')
const receiptList = ref([])
const placeholder = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="100" height="100"%3E%3Crect fill="%23eee" width="100" height="100"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="12" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EImage%3C/text%3E%3C/svg%3E'

const tabs = ref([
  { key: 'all', nameKey: 'receiptIndex.tab_all' },
  { key: 'pending', nameKey: 'receiptIndex.tab_pending' },
  { key: 'shipped', nameKey: 'receiptIndex.tab_shipped' },
  { key: 'received', nameKey: 'receiptIndex.tab_received' }
])

const onTabChange = () => {
  loadData()
}

const logisticsStatusType = (status) => {
  const map = {
    pending: 'default',
    shipped: 'primary',
    received: 'success',
    cancelled: 'danger'
  }
  return map[status] || 'default'
}

const logisticsStatusText = (status) => {
  const map = {
    pending: 'receiptIndex.status_pending',
    shipped: 'receiptIndex.status_shipped',
    received: 'receiptIndex.status_received',
    cancelled: 'receiptIndex.status_cancelled'
  }
  return map[status] ? t(map[status]) : status
}

const viewLogistics = (item) => {
  showToast(`${t('receiptIndex.logistics_info')}: ${item.logistics_company || ''} ${item.logistics_no || ''}`)
}

const handleConfirmReceipt = async (item) => {
  try {
    await showConfirmDialog({
      title: t('receiptIndex.confirm_receipt_title'),
      message: t('receiptIndex.confirm_receipt_message', { name: item.goods_name || item.prize_name })
    })
  } catch {
    return
  }

  showLoadingToast({ message: t('receiptIndex.confirming'), forbidClick: true, duration: 0 })
  try {
    const res = await api.post('/order/confirm_receipt', { order_id: item.id })
    if (res.code === 200) {
      showToast(t('receiptIndex.confirm_success'))
      await loadData()
    } else {
      showToast(res.msg || t('receiptIndex.operation_failed'))
    }
  } catch (e) {
    // handled by interceptor
  } finally {
    closeToast()
  }
}

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    const params = { type: 'receipt' }
    if (activeTab.value !== 'all') {
      params.status = activeTab.value
    }
    const res = await api.get('/order/list', { params })
    receiptList.value = res.data?.list || res.data || []
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.receipt-index {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 20px;
}

.skeleton-wrap { padding: 12px; }
.skeleton-card {
  display: flex;
  gap: 12px;
  padding: 14px;
  margin-bottom: 10px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
}
.skeleton-img {
  width: 80px;
  height: 80px;
  border-radius: var(--radius-md);
  flex-shrink: 0;
}
.skeleton-line {
  flex: 1;
  height: 14px;
  margin-bottom: 8px;
  border-radius: var(--radius-xs);
}
.skeleton-line.short { width: 50%; }

.receipt-list { padding: 12px; }
.receipt-card {
  padding: 14px 16px;
  margin-bottom: 10px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.receipt-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 10px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--divider);
}
.receipt-no {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
}
.receipt-body {
  display: flex;
  gap: 12px;
  margin-bottom: 10px;
}
.receipt-img {
  width: 80px;
  height: 80px;
  border-radius: var(--radius-md);
  object-fit: cover;
  flex-shrink: 0;
}
.receipt-info { flex: 1; min-width: 0; }
.receipt-name {
  font-size: var(--fs-md);
  font-weight: var(--fw-medium);
  color: var(--text-primary);
  margin-bottom: 8px;
}
.receipt-time {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
}
.receipt-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 10px;
  border-top: 1px solid var(--divider);
}
</style>
