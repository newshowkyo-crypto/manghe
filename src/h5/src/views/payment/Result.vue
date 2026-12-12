<!-- 原版页面路径: /pages/payment/result -->
<template>
  <div class="payment-result">
    <van-nav-bar :title="$t('nav.payment_result')" left-arrow @click-left="$router.back()" />

    <div class="result-content">
      <!-- 状态图标 -->
      <div class="status-icon">
        <van-icon
          :name="isSuccess ? 'checked' : 'cross'"
          size="60"
          :color="isSuccess ? 'var(--success)' : 'var(--danger)'"
        />
      </div>

      <!-- 状态文字 -->
      <div class="status-text" :class="{ success: isSuccess, fail: !isSuccess }">
        {{ isSuccess ? $t('nav.pay_success') : $t('order.pay_failed') }}
      </div>

      <!-- 金额信息 -->
      <div class="amount-card" v-if="orderInfo.amount">
        <div class="amount-label">{{ $t('payment.amount') }}</div>
        <div class="amount-value">{{ $formatCurrency(orderInfo.amount, { divideBy100: false }) }}</div>
      </div>

      <!-- 订单信息 -->
      <div class="info-card" v-if="orderInfo.order_no">
        <div class="info-row">
          <span class="info-label">{{ $t('complaint.detail_order_no') }}</span>
          <span class="info-value">{{ orderInfo.order_no }}</span>
        </div>
        <div class="info-row">
          <span class="info-label">{{ $t('order.pay_method') }}</span>
          <span class="info-value">{{ orderInfo.pay_type_text || $t('order.pay_online') }}</span>
        </div>
        <div class="info-row">
          <span class="info-label">{{ $t('rechargeDetail.pay_time') }}</span>
          <span class="info-value">{{ formatTime(orderInfo.pay_time) }}</span>
        </div>
      </div>

      <!-- 操作按钮 -->
      <div class="action-btns">
        <van-button type="primary" round block @click="$router.push('/order')">
          {{ $t('order.view_order') }}
        </van-button>
        <van-button plain round block style="margin-top: 10px" @click="$router.push('/')">
          {{ $t('order.back_home') }}
        </van-button>
      </div>

      <!-- 底部按钮配置 -->
      <div class="config-btns" v-if="buttons.length">
        <van-button
          v-for="btn in buttons"
          :key="btn.id"
          type="primary"
          plain
          round
          block
          style="margin-top: 8px"
          @click="handleButtonAction(btn)"
        >
          {{ btn.title }}
        </van-button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import originalApi from '../../utils/originalApi'
import { useI18n } from 'vue-i18n'

// 模板/脚本均使用 t()，此前脚本段未定义（未定义引用，触发即 ReferenceError）
const { t } = useI18n()

const route = useRoute()
const isSuccess = ref(route.query.status === 'success')
const orderInfo = ref({})
const buttons = ref([])

const formatTime = (ts) => {
  if (!ts) return ''
  const d = new Date(ts)
  if (isNaN(d.getTime())) return ts
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const handleButtonAction = (btn) => {
  if (btn.action_value) {
    // 处理按钮动作
  }
}

const loadData = async () => {
  try {
    const res = await originalApi.get('/common/get_front_buttons', {
      params: { scene: 'payment_result' }
    })
    buttons.value = res?.data?.payment_result || []
  } catch (e) {
    // handled by interceptor
  }
}

onMounted(() => {
  // 从路由参数获取订单信息
  orderInfo.value = {
    order_no: route.query.order_no || '',
    amount: route.query.amount || '',
    pay_type_text: route.query.pay_type || t('order.pay_online'),
    pay_time: route.query.pay_time || Date.now()
  }
  loadData()
})
</script>

<style scoped>
.payment-result {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 20px;
}

.result-content {
  padding: 40px 20px;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.status-icon {
  margin-bottom: 16px;
}
.status-text { text-align: center;
  font-size: var(--fs-2xl);
  font-weight: var(--fw-bold);
  margin-bottom: 24px;
}
.status-text.success {
  color: var(--success);
}
.status-text.fail {
  color: var(--danger);
}

.amount-card {
  width: 100%;
  padding: 20px;
  margin-bottom: 16px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  text-align: center;
}
.amount-label {
  font-size: var(--fs-sm);
  color: var(--text-placeholder);
  margin-bottom: 8px;
}
.amount-value {
  font-size: clamp(22px, 7vw, 36px);
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
  font-weight: var(--fw-bold);
  color: var(--brand-primary-text);
}

.info-card {
  width: 100%;
  padding: 14px 16px;
  margin-bottom: 24px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.info-row {
  gap: 12px;
  overflow-wrap: anywhere;
  display: flex;
  justify-content: space-between;
  padding: 8px 0;
  border-bottom: 1px solid var(--divider);
}
.info-row:last-child { border-bottom: none; }
.info-label {
  font-size: var(--fs-sm);
  color: var(--text-placeholder);
}
.info-value {
  font-size: var(--fs-sm);
  color: var(--text-primary);
}

.action-btns {
  width: 100%;
}
.config-btns {
  width: 100%;
  margin-top: 8px;
}
</style>
