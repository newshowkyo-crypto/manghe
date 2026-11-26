<!-- 原版页面路径: /pages/shop/paySuccess -->
<template>
  <div class="pay-success">
    <van-loading v-if="loading" />
    <van-empty v-else-if="!paid" :description="$t('shopContract.payment_unconfirmed')">
      <van-button @click="loadOrder">{{ $t('commonPage.reload') }}</van-button>
    </van-empty>
    <div v-else class="success-content">
      <!-- 成功图标 -->
      <div class="success-icon">
        <van-icon name="checked" size="80" color="var(--success)" />
      </div>

      <!-- 成功文字 -->
      <div class="success-text">{{ $t('paySuccess.pay_success') }}</div>
      <div class="success-desc">{{ $t('paySuccess.thanks_purchase') }}</div>

      <!-- 订单信息 -->
      <div class="order-card" v-if="orderNo">
        <div class="order-row">
          <span class="label">{{ $t('paySuccess.order_no') }}</span>
          <span class="value">{{ orderNo }}</span>
        </div>
        <div class="order-row">
          <span class="label">{{ $t('paySuccess.pay_amount') }}</span>
          <span class="value price">{{ amount }}</span>
        </div>
      </div>

      <!-- 操作按钮 -->
      <div class="action-btns">
        <van-button type="primary" round block @click="$router.push('/order')">
          {{ $t('paySuccess.view_order') }}
        </van-button>
        <van-button plain round block style="margin-top: 10px" @click="$router.push('/')">
          {{ $t('paySuccess.back_home') }}
        </van-button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import originalApi from '../../utils/originalApi'
import { formatOrderMoney } from '../../utils/shopMoney'
const { t } = useI18n()
const route = useRoute(), detail = ref(null), loading = ref(true)
const orderNo = computed(() => detail.value?.order_no || '')
const paid = computed(() => detail.value?.payment_status === 'paid' && [1,2,3].includes(detail.value?.status))
const amount = computed(() => formatOrderMoney(detail.value?.total, detail.value, t('shopContract.amount_review')))
const loadOrder = async () => {
  loading.value = true
  try { detail.value = await originalApi.get('/order/get_goods_order_info', { params: { order_no: route.query.order_no } }) }
  catch { detail.value = null }
  finally { loading.value = false }
}
onMounted(loadOrder)
</script>

<style scoped>
.pay-success {
  min-height: 100vh;
  background: var(--bg-page);
  display: flex;
  align-items: center;
  justify-content: center;
}

.success-content {
  width: 100%;
  padding: 40px 20px;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.success-icon {
  margin-bottom: 20px;
}
.success-text {
  font-size: var(--fs-2xl);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin-bottom: 8px;
}
.success-desc {
  font-size: var(--fs-sm);
  color: var(--text-placeholder);
  margin-bottom: 32px;
}

.order-card {
  width: 100%;
  padding: 14px 16px;
  margin-bottom: 32px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.order-row {
  display: flex;
  justify-content: space-between;
  padding: 8px 0;
  border-bottom: 1px solid var(--divider);
}
.order-row:last-child { border-bottom: none; }
.label {
  font-size: var(--fs-sm);
  color: var(--text-placeholder);
}
.value {
  font-size: var(--fs-sm);
  color: var(--text-primary);
}
.value.price {
  color: var(--brand-primary-text);
  font-weight: var(--fw-bold);
}

.action-btns {
  width: 100%;
}
</style>
