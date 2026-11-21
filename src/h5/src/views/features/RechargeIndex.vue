<template>
  <div class="recharge-index">
    <van-nav-bar :title="$t('rechargeIndex.title')" left-arrow @click-left="$router.back()" />

    <!-- 充值优惠横幅 -->
    <div class="promo-banner" v-if="promoText">
      <van-icon name="volume-o" size="16" color="var(--brand-primary)" />
      <span class="promo-text">{{ promoText }}</span>
    </div>

    <!-- 充值金额档位 -->
    <div class="section-title-bar">
      <span class="section-title">{{ $t('rechargeIndex.select_amount') }}</span>
    </div>

    <div class="amount-grid">
      <div
        class="amount-card"
        v-for="item in amountOptions"
        :key="item.value"
        :class="{ 'active': selectedAmount === item.value, 'custom': item.value === 'custom' }"
        @click="selectAmount(item)"
      >
        <div class="amount-value">{{ item.value === 'custom' ? $t('rechargeIndex.custom') : $formatCurrency(item.value, { divideBy100: false }) }}</div>
        <div class="amount-gift" v-if="item.gift">
          {{ $t('rechargeIndex.gift_suffix', { gift: item.gift }) }}
        </div>
      </div>
    </div>

    <!-- 自定义金额输入 -->
    <div v-if="selectedAmount === 'custom'" class="custom-amount">
      <van-field
        v-model="customAmount"
        type="digit"
        :label="$t('rechargeIndex.custom_amount_label')"
        :placeholder="$t('rechargeIndex.custom_amount_placeholder')"
        clearable
      >
        <template #button>
          <span class="unit">{{ $t('rechargeIndex.unit_yuan') }}</span>
        </template>
      </van-field>
    </div>

    <!-- 支付方式 -->
    <div class="section-title-bar">
      <span class="section-title">{{ $t('rechargeIndex.payment_method') }}</span>
    </div>

    <van-radio-group v-model="paymentMethod" class="pay-methods">
      <div
        class="pay-method-card"
        v-for="method in paymentMethods"
        :key="method.key"
        :class="{ 'active': paymentMethod === method.key }"
        @click="paymentMethod = method.key"
      >
        <van-icon :name="method.icon" size="24" :color="method.color" />
        <div class="pay-method-info">
          <div class="pay-method-name">{{ method.nameKey ? $t(method.nameKey) : method.name }}</div>
          <div class="pay-method-desc">{{ method.descKey ? $t(method.descKey) : method.desc }}</div>
        </div>
        <van-radio :name="method.key" checked-color="var(--brand-primary)" />
      </div>
    </van-radio-group>

    <!-- 充值信息 -->
    <div class="recharge-info">
      <div class="info-row">
        <span class="info-label">{{ $t('rechargeIndex.recharge_amount') }}</span>
        <span class="info-value price">{{ $formatCurrency(finalAmount, { divideBy100: false }) }}</span>
      </div>
      <div class="info-row" v-if="giftAmount">
        <span class="info-label">{{ $t('rechargeIndex.gift_amount') }}</span>
        <span class="info-value text-success">{{ $formatCurrency(giftAmount, { divideBy100: false }) }}</span>
      </div>
      <div class="info-row">
        <span class="info-label">{{ $t('rechargeIndex.actual_amount') }}</span>
        <span class="info-value text-brand">{{ $formatCurrency(actualAmount, { divideBy100: false }) }}</span>
      </div>
    </div>

    <!-- 底部按钮 -->
    <div class="bottom-bar">
      <van-button
        type="primary"
        block
        round
        :loading="submitting"
        :disabled="!canSubmit"
        @click="handleRecharge"
      >
        {{ $t('rechargeIndex.confirm_recharge') }} {{ $formatCurrency(finalAmount, { divideBy100: false }) }}
      </van-button>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { showToast, showLoadingToast, closeToast } from 'vant'
import api from '../../utils/api'

const router = useRouter()
const selectedAmount = ref(6)
const customAmount = ref('')
const paymentMethod = ref('wechat')
const submitting = ref(false)
const promoText = ref('')
const config = ref({})

const amountOptions = ref([
  { value: 6, gift: '' },
  { value: 30, gift: '' },
  { value: 68, gift: '' },
  { value: 128, gift: '' },
  { value: 328, gift: '' },
  { value: 648, gift: '' },
  { value: 'custom', gift: '' }
])

const paymentMethods = ref([
  { key: 'wechat', nameKey: 'rechargeIndex.payment_wechat', descKey: 'rechargeIndex.payment_wechat_desc', icon: 'wechat', color: '#07C160' },
  { key: 'alipay', nameKey: 'rechargeIndex.payment_alipay', descKey: 'rechargeIndex.payment_alipay_desc', icon: 'alipay', color: '#1989FA' },
  { key: 'unionpay', nameKey: 'rechargeIndex.payment_unionpay', descKey: 'rechargeIndex.payment_unionpay_desc', icon: 'credit-pay', color: '#FF976A' }
])

const finalAmount = computed(() => {
  if (selectedAmount.value === 'custom') {
    return parseFloat(customAmount.value) || 0
  }
  return selectedAmount.value
})

const giftAmount = computed(() => {
  const item = amountOptions.value.find(a => a.value === selectedAmount.value)
  if (!item) return 0
  const gift = parseFloat(item.gift) || 0
  return gift
})

const actualAmount = computed(() => {
  return (finalAmount.value + giftAmount.value).toFixed(2)
})

const canSubmit = computed(() => {
  return finalAmount.value > 0
})

const selectAmount = (item) => {
  selectedAmount.value = item.value
  if (item.value === 'custom') {
    customAmount.value = ''
  }
}

const handleRecharge = async () => {
  if (!canSubmit.value) return showToast($t('rechargeIndex.invalid_amount'))

  showLoadingToast({ message: $t('rechargeIndex.submitting'), forbidClick: true, duration: 0 })
  try {
    const res = await api.post('/order/recharge', {
      amount: finalAmount.value,
      payment_method: paymentMethod.value,
      gift_amount: giftAmount.value
    })
    if (res.code === 200) {
      const orderId = res.data?.order_id || res.data?.id
      if (orderId) {
        router.push(`/recharge-detail?id=${orderId}`)
      } else {
        showToast($t('rechargeIndex.recharge_success'))
        router.back()
      }
    } else {
      showToast(res.msg || $t('rechargeIndex.submit_failed'))
    }
  } catch (e) {
    // handled by interceptor
  } finally {
    closeToast()
  }
}

const loadConfig = async () => {
  try {
    // 原版契约：/api/common/get_config/recharge 返回充值配置
    const res = await api.get('/common/get_config/recharge')
    const data = res.data || {}
    config.value = data
    if (data.list?.length) {
      amountOptions.value = data.list
    }
    if (data.promo_text || data.promo) {
      promoText.value = data.promo_text || data.promo
    }
  } catch (e) {
    // 使用默认档位
  }
}

onMounted(() => {
  loadConfig()
})
</script>

<style scoped>
.recharge-index {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 80px;
}

.promo-banner {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 12px;
  padding: 10px 14px;
  background: var(--brand-primary-light);
  border-radius: var(--radius-md);
}
.promo-text {
  font-size: var(--fs-xs);
  color: var(--brand-primary-600);
}

.section-title-bar {
  padding: 12px 16px 8px;
}
.section-title {
  font-size: var(--fs-lg);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
}

.amount-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
  padding: 0 12px;
}
.amount-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 14px 8px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-md);
  border: 2px solid transparent;
  box-shadow: var(--shadow-card);
  transition: all 0.2s;
}
.amount-card.active {
  border-color: var(--brand-primary);
  background: var(--brand-primary-light);
}
.amount-card:active { transform: scale(0.96); }
.amount-value {
  font-size: var(--fs-lg);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
}
.amount-card.active .amount-value {
  color: var(--brand-primary);
}
.amount-gift {
  font-size: var(--fs-2xs);
  color: var(--success);
  margin-top: 4px;
}

.custom-amount {
  margin: 12px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-md);
  overflow: hidden;
}
.unit {
  font-size: var(--fs-sm);
  color: var(--text-secondary);
}

.pay-methods { padding: 0 12px; }
.pay-method-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
  margin-bottom: 8px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-card);
  border: 2px solid transparent;
  transition: all 0.2s;
}
.pay-method-card.active {
  border-color: var(--brand-primary);
}
.pay-method-info { flex: 1; }
.pay-method-name {
  font-size: var(--fs-md);
  font-weight: var(--fw-medium);
  color: var(--text-primary);
}
.pay-method-desc {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
  margin-top: 2px;
}

.recharge-info {
  margin: 12px;
  padding: 14px 16px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-card);
}
.info-row {
  display: flex;
  justify-content: space-between;
  padding: 6px 0;
}
.info-label {
  font-size: var(--fs-sm);
  color: var(--text-secondary);
}
.info-value {
  font-size: var(--fs-md);
  font-weight: var(--fw-medium);
}

.bottom-bar {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  max-width: 500px;
  margin: 0 auto;
  padding: 10px 15px;
  background: var(--bg-card-solid);
  border-top: 1px solid var(--border-color);
}
</style>
