<template>
  <div class="recharge-detail">
    <van-nav-bar :title="t('rechargeDetail.title')" left-arrow @click-left="$router.back()" />

    <!-- 加载骨架 -->
    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-card">
        <div class="skeleton-line skeleton"></div>
        <div class="skeleton-line short skeleton"></div>
        <div class="skeleton-line skeleton"></div>
        <div class="skeleton-line short skeleton"></div>
      </div>
    </div>

    <!-- 错误状态 -->
    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="t('rechargeDetail.load_failed')">
        <van-button type="primary" round @click="loadData">{{ t('rechargeDetail.reload') }}</van-button>
      </van-empty>
    </div>

    <template v-else-if="order">
      <!-- 状态卡片 -->
      <div class="status-card">
        <div class="status-icon">
          <van-icon
            :name="statusIcon"
            size="40"
            :color="statusColor"
          />
        </div>
        <div class="status-text">{{ statusText }}</div>
        <div class="status-amount" v-if="order.status !== 'paid' && order.status !== 'success'">
          {{ $formatCurrency(order.amount, { divideBy100: false }) }}
        </div>
      </div>

      <!-- 支付二维码占位（未支付时） -->
      <div v-if="order.status === 'pending' || order.status === 'unpaid'" class="qrcode-card">
        <div class="qrcode-title">{{ t('rechargeDetail.qrcode_title', { payment: paymentName }) }}</div>
        <div class="qrcode-placeholder">
          <van-icon name="qr-invalid" size="64" color="var(--text-disabled)" />
          <div class="qrcode-tip">{{ t('rechargeDetail.qrcode_tip') }}</div>
        </div>
      </div>

      <!-- 订单信息 -->
      <div class="info-card">
        <div class="info-row">
          <span class="info-label">{{ t('rechargeDetail.order_no') }}</span>
          <span class="info-value">{{ order.order_no || order.id }}</span>
        </div>
        <div class="info-row">
          <span class="info-label">{{ t('rechargeDetail.recharge_amount') }}</span>
          <span class="info-value price">{{ $formatCurrency(order.amount, { divideBy100: false }) }}</span>
        </div>
        <div class="info-row" v-if="order.gift_amount">
          <span class="info-label">{{ t('rechargeDetail.gift_amount') }}</span>
          <span class="info-value text-success">{{ $formatCurrency(order.gift_amount, { divideBy100: false }) }}</span>
        </div>
        <div class="info-row">
          <span class="info-label">{{ t('rechargeDetail.payment_method') }}</span>
          <span class="info-value">{{ paymentName }}</span>
        </div>
        <div class="info-row">
          <span class="info-label">{{ t('rechargeDetail.order_status') }}</span>
          <van-tag :type="statusTagType" size="small">{{ statusText }}</van-tag>
        </div>
        <div class="info-row">
          <span class="info-label">{{ t('rechargeDetail.create_time') }}</span>
          <span class="info-value">{{ order.created_at || order.create_time }}</span>
        </div>
        <div class="info-row" v-if="order.pay_time">
          <span class="info-label">{{ t('rechargeDetail.pay_time') }}</span>
          <span class="info-value">{{ order.pay_time }}</span>
        </div>
      </div>

      <!-- 操作按钮 -->
      <div class="action-bar" v-if="canCancel">
        <van-button
          type="danger"
          plain
          block
          round
          :loading="cancelling"
          @click="handleCancel"
        >
          {{ t('rechargeDetail.cancel_order') }}
        </van-button>
      </div>
    </template>

    <van-empty v-else :description="t('rechargeDetail.order_not_exist')" />
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { showToast, showConfirmDialog } from 'vant'
import api from '../../utils/api'
import { useI18n } from 'vue-i18n'

// $t 是模板全局属性，脚本段不可直接用（此前脚本内直接调用为未定义引用，触发即 ReferenceError）
const { t } = useI18n()

const route = useRoute()
const router = useRouter()
const loading = ref(true)
const error = ref(false)
const cancelling = ref(false)
const order = ref(null)

const statusMap = {
  pending: { text: 'rechargeDetail.status_pending', icon: 'clock-o', color: 'var(--warning)', tag: 'warning' },
  unpaid: { text: 'rechargeDetail.status_pending', icon: 'clock-o', color: 'var(--warning)', tag: 'warning' },
  paid: { text: 'rechargeDetail.status_paid', icon: 'checked', color: 'var(--success)', tag: 'success' },
  success: { text: 'rechargeDetail.status_success', icon: 'checked', color: 'var(--success)', tag: 'success' },
  failed: { text: 'rechargeDetail.status_failed', icon: 'clear', color: 'var(--danger)', tag: 'danger' },
  cancelled: { text: 'rechargeDetail.status_cancelled', icon: 'cross', color: 'var(--text-disabled)', tag: 'default' },
  expired: { text: 'rechargeDetail.status_expired', icon: 'cross', color: 'var(--text-disabled)', tag: 'default' }
}

const statusText = computed(() => {
  if (!order.value) return ''
  const map = statusMap[order.value.status] || statusMap.pending
  return t(map.text)
})

const statusIcon = computed(() => {
  if (!order.value) return ''
  const map = statusMap[order.value.status] || statusMap.pending
  return map.icon
})

const statusColor = computed(() => {
  if (!order.value) return ''
  const map = statusMap[order.value.status] || statusMap.pending
  return map.color
})

const statusTagType = computed(() => {
  if (!order.value) return 'default'
  const map = statusMap[order.value.status] || statusMap.pending
  return map.tag
})

const paymentName = computed(() => {
  if (!order.value) return ''
  const map = {
    wechat: 'rechargeDetail.payment_wechat',
    alipay: 'rechargeDetail.payment_alipay',
    unionpay: 'rechargeDetail.payment_unionpay'
  }
  return map[order.value.payment_method] ? t(map[order.value.payment_method]) : order.value.payment_method
})

const canCancel = computed(() => {
  if (!order.value) return false
  return ['pending', 'unpaid'].includes(order.value.status)
})

const handleCancel = async () => {
  try {
    await showConfirmDialog({
      title: t('rechargeDetail.cancel_order_title'),
      message: t('rechargeDetail.cancel_order_message')
    })
  } catch {
    return
  }
  cancelling.value = true
  try {
    const res = await api.post(`/order/cancel/${order.value.id}`)
    if (res.code === 200) {
      showToast(t('rechargeDetail.cancelled'))
      await loadData()
    } else {
      showToast(res.msg || t('rechargeDetail.cancel_failed'))
    }
  } catch (e) {
    // handled by interceptor
  } finally {
    cancelling.value = false
  }
}

const loadData = async () => {
  const id = route.query.id
  if (!id) {
    error.value = true
    loading.value = false
    return
  }
  loading.value = true
  error.value = false
  try {
    const res = await api.get(`/order/detail/${id}`)
    order.value = res.data || null
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.recharge-detail {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 80px;
}

.skeleton-wrap { padding: 12px; }
.skeleton-card {
  padding: 16px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
}
.skeleton-line {
  height: 14px;
  margin-bottom: 10px;
  border-radius: var(--radius-xs);
}
.skeleton-line.short { width: 50%; }

.status-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 30px 20px;
  margin: 12px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.status-text {
  font-size: var(--fs-xl);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin-top: 10px;
}
.status-amount {
  font-size: var(--fs-4xl);
  font-weight: var(--fw-bold);
  color: var(--brand-primary-text);
  margin-top: 8px;
}

.qrcode-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 20px;
  margin: 12px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.qrcode-title {
  font-size: var(--fs-md);
  color: var(--text-secondary);
  margin-bottom: 16px;
}
.qrcode-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 180px;
  height: 180px;
  border: 2px dashed var(--border-color-strong);
  border-radius: var(--radius-md);
}
.qrcode-tip {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
  margin-top: 8px;
}

.info-card {
  margin: 12px;
  padding: 14px 16px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.info-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 0;
  border-bottom: 1px solid var(--divider);
}
.info-row:last-child { border-bottom: none; }
.info-label {
  font-size: var(--fs-sm);
  color: var(--text-secondary);
}
.info-value {
  font-size: var(--fs-md);
  color: var(--text-primary);
}

.action-bar {
  padding: 20px 15px;
}
</style>
