<template>
  <div class="withdrawal-index">
    <van-nav-bar :title="t('withdrawalIndex.title')" left-arrow @click-left="$router.back()" />

    <!-- 可提现余额 -->
    <div class="balance-card">
      <div class="label">{{ t('withdrawalIndex.available_balance') }}</div>
      <div class="amount">{{ $formatCurrency(balance.balance || 0, { divideBy100: false }) }}</div>
    </div>

    <!-- 提现配置信息 -->
    <div class="config-card">
      <div class="config-row">
        <span class="config-label">{{ t('withdrawalIndex.withdrawal_threshold') }}</span>
        <span class="config-value">{{ t('withdrawalIndex.threshold_min') }} ¥{{ config.min_amount || 100 }}</span>
      </div>
      <div class="config-row">
        <span class="config-label">{{ t('withdrawalIndex.fee_rate') }}</span>
        <span class="config-value">{{ config.fee_rate || 0 }}%</span>
      </div>
      <div class="config-row">
        <span class="config-label">{{ t('withdrawalIndex.daily_limit') }}</span>
        <span class="config-value">¥{{ config.daily_limit || 50000 }}</span>
      </div>
      <div class="config-tip" v-if="config.tip">
        <van-icon name="info-o" size="13" color="var(--brand-primary-text)" />
        <span>{{ config.tip }}</span>
      </div>
    </div>

    <!-- 提现表单 -->
    <van-form @submit="handleSubmit" ref="formRef">
      <van-cell-group inset style="margin-top: 12px">
        <van-field
          v-model="form.amount"
          name="amount"
          type="digit"
          :label="t('withdrawalIndex.amount_label')"
          :placeholder="t('withdrawalIndex.amount_placeholder')"
          clearable
          :rules="[
            { required: true, message: t('withdrawalIndex.amount_required') },
            { validator: validateAmount, message: t('withdrawalIndex.amount_invalid') }
          ]"
        >
          <template #button>
            <van-button size="small" type="primary" plain @click="fillAll">{{ t('withdrawalIndex.withdraw_all') }}</van-button>
          </template>
        </van-field>
        <van-field
          v-model="form.account"
          name="account"
          :label="t('withdrawalIndex.account_label')"
          :placeholder="t('withdrawalIndex.account_placeholder')"
          clearable
          :rules="[{ required: true, message: t('withdrawalIndex.account_required') }]"
        />
        <van-field
          v-model="form.real_name"
          name="real_name"
          :label="t('withdrawalIndex.real_name_label')"
          :placeholder="t('withdrawalIndex.real_name_placeholder')"
          clearable
          :rules="[{ required: true, message: t('withdrawalIndex.real_name_required') }]"
        />
        <van-field
          v-model="form.remark"
          name="remark"
          :label="t('withdrawalIndex.remark_label')"
          :placeholder="t('withdrawalIndex.remark_placeholder')"
          clearable
        />
      </van-cell-group>
    </van-form>

    <!-- 手续费提示 -->
    <div class="fee-tip" v-if="form.amount">
      {{ t('withdrawalIndex.fee_tip', { fee: feeAmount, actual: actualAmount }) }}
    </div>

    <div class="submit-bar">
      <van-button type="primary" block round native-type="submit" :loading="submitting" @click="handleSubmit">
        {{ t('withdrawalIndex.submit') }}
      </van-button>
    </div>

    <!-- 提现记录 -->
    <div class="section-title-bar">
      <span class="section-title">{{ t('withdrawalIndex.records_title') }}</span>
    </div>

    <!-- 加载骨架 -->
    <div v-if="loadingRecords" class="skeleton-wrap">
      <div class="skeleton-card" v-for="i in 3" :key="i">
        <div class="skeleton-line skeleton"></div>
        <div class="skeleton-line short skeleton"></div>
      </div>
    </div>

    <!-- 空状态 -->
    <van-empty v-else-if="!records.length" :description="t('withdrawalIndex.empty_records')" />

    <!-- 记录列表 -->
    <div v-else class="record-list">
      <div class="record-item" v-for="item in records" :key="item.id">
        <div class="record-left">
          <div class="record-title">{{ t('withdrawalIndex.title') }} {{ $formatCurrency(item.amount, { divideBy100: false }) }}</div>
          <div class="record-time">{{ item.created_at || item.create_time }}</div>
        </div>
        <div class="record-right">
          <span class="record-amount">-{{ $formatCurrency(item.amount, { divideBy100: false }) }}</span>
          <van-tag :type="recordStatusType(item.status)" size="small">
            {{ recordStatusText(item.status) }}
          </van-tag>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { showToast, showLoadingToast, closeToast } from 'vant'
import api from '../../utils/api'
import { useI18n } from 'vue-i18n'

// $t 是模板全局属性，脚本段不可直接用（此前脚本内直接调用为未定义引用，触发即 ReferenceError）
const { t } = useI18n()

const formRef = ref(null)
const submitting = ref(false)
const balance = ref({})
const config = ref({})
const records = ref([])
const loadingRecords = ref(true)

const form = ref({
  amount: '',
  account: '',
  real_name: '',
  remark: ''
})

const feeRate = computed(() => config.value.fee_rate || 0)
const feeAmount = computed(() => {
  const amount = parseFloat(form.value.amount) || 0
  return (amount * feeRate.value / 100).toFixed(2)
})
const actualAmount = computed(() => {
  const amount = parseFloat(form.value.amount) || 0
  return (amount - parseFloat(feeAmount.value)).toFixed(2)
})

const validateAmount = (val) => {
  return parseFloat(val) > 0
}

const fillAll = () => {
  form.value.amount = balance.value.balance || ''
}

const recordStatusType = (status) => {
  const map = {
    pending: 'warning',
    processing: 'primary',
    success: 'success',
    failed: 'danger',
    rejected: 'danger'
  }
  return map[status] || 'default'
}

const recordStatusText = (status) => {
  const map = {
    pending: 'withdrawalIndex.status_pending',
    processing: 'withdrawalIndex.status_processing',
    success: 'withdrawalIndex.status_success',
    failed: 'withdrawalIndex.status_failed',
    rejected: 'withdrawalIndex.status_rejected'
  }
  return map[status] ? t(map[status]) : status
}

const handleSubmit = async () => {
  if (!form.value.amount || parseFloat(form.value.amount) <= 0) {
    return showToast(t('withdrawalIndex.invalid_amount'))
  }
  if (!form.value.account) {
    return showToast(t('withdrawalIndex.account_required'))
  }
  if (!form.value.real_name) {
    return showToast(t('withdrawalIndex.real_name_required'))
  }

  showLoadingToast({ message: t('withdrawalIndex.submitting'), forbidClick: true, duration: 0 })
  try {
    const res = await api.post('/order/withdraw', {
      amount: parseFloat(form.value.amount),
      account: form.value.account,
      real_name: form.value.real_name,
      remark: form.value.remark
    })
    if (res.code === 200) {
      showToast(t('withdrawalIndex.submit_success'))
      form.value.amount = ''
      form.value.account = ''
      form.value.real_name = ''
      form.value.remark = ''
      await loadBalance()
      await loadRecords()
    } else {
      showToast(res.msg || t('withdrawalIndex.submit_failed'))
    }
  } catch (e) {
    // handled by interceptor
  } finally {
    closeToast()
  }
}

const loadBalance = async () => {
  try {
    const res = await api.get('/member/balance')
    balance.value = res.data || {}
  } catch (e) {
    // ignore
  }
}

const loadRecords = async () => {
  loadingRecords.value = true
  try {
    const res = await api.get('/order/list', { params: { type: 'withdraw', limit: 20 } })
    records.value = res.data?.list || res.data || []
  } catch (e) {
    // ignore
  } finally {
    loadingRecords.value = false
  }
}

const loadConfig = async () => {
  try {
    // 原版契约：/api/common/get_config/withdrawal 返回提现配置
    const res = await api.get('/common/get_config/withdrawal')
    config.value = res.data || {}
  } catch (e) {
    // 使用默认配置
  }
}

onMounted(async () => {
  await Promise.all([loadBalance(), loadConfig(), loadRecords()])
})
</script>

<style scoped>
.withdrawal-index {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 20px;
}

.balance-card {
  margin: 12px;
  padding: 24px 20px;
  background: var(--brand-gradient);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-brand);
  color: var(--c-on-light);
  text-align: center;
}
.label {
  font-size: var(--fs-sm);
}
.amount {
  font-size: var(--fs-4xl);
  font-weight: var(--fw-bold);
  margin-top: 8px;
}

.config-card {
  margin: 12px;
  padding: 14px 16px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.config-row {
  display: flex;
  justify-content: space-between;
  padding: 6px 0;
}
.config-label {
  font-size: var(--fs-sm);
  color: var(--text-secondary);
}
.config-value {
  font-size: var(--fs-sm);
  color: var(--text-primary);
  font-weight: var(--fw-medium);
}
.config-tip {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--divider);
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
}

.fee-tip {
  margin: 0 16px;
  font-size: var(--fs-xs);
  color: var(--text-secondary);
}

.submit-bar {
  padding: 16px 15px;
}

.section-title-bar {
  padding: 12px 16px 8px;
}
.section-title {
  font-size: var(--fs-lg);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
}

.skeleton-wrap { padding: 0 12px; }
.skeleton-card {
  padding: 14px 16px;
  margin-bottom: 8px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-md);
}
.skeleton-line {
  height: 14px;
  margin-bottom: 6px;
  border-radius: var(--radius-xs);
}
.skeleton-line.short { width: 50%; }

.record-list { padding: 0 12px; }
.record-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 14px 16px;
  margin-bottom: 8px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-card);
}
.record-title {
  font-size: var(--fs-md);
  color: var(--text-primary);
  margin-bottom: 4px;
}
.record-time {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
}
.record-right {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
}
.record-amount {
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: var(--danger);
}
</style>
