<!-- 原版页面路径: /pages/my/invite/withdraw -->
<template>
  <div class="invite-withdraw">
    <van-nav-bar :title="$t('InviteWithdraw.title')" left-arrow @click-left="$router.back()" />

    <div class="withdraw-header">
      <div class="balance-info">
        <div class="balance-label">{{ $t('InviteWithdraw.balance_label') }}</div>
        <div class="balance-amount">{{ $formatCurrency(userInfo.balance || 0, { divideBy100: false }) }}</div>
      </div>
    </div>

    <van-form @submit="onSubmit">
      <van-cell-group inset :title="$t('InviteWithdraw.form_title')">
        <van-field
          v-model="form.amount"
          :label="$t('InviteWithdraw.amount_label')"
          type="number"
          :placeholder="$t('InviteWithdraw.amount_placeholder')"
          required
          :rules="[{ required: true, message: $t('InviteWithdraw.amount_required') }]"
        />
        <van-field
          v-model="form.bank_id"
          is-link
          readonly
          :label="$t('InviteWithdraw.bank_label')"
          :placeholder="$t('InviteWithdraw.bank_placeholder')"
          @click="showBankPicker = true"
          required
          :rules="[{ required: true, message: $t('InviteWithdraw.bank_required') }]"
        />
        <van-field
          v-model="form.account"
          :label="$t('InviteWithdraw.account_label')"
          :placeholder="$t('InviteWithdraw.account_placeholder')"
          required
          :rules="[{ required: true, message: $t('InviteWithdraw.account_required') }]"
        />
        <van-field
          v-model="form.account_name"
          :label="$t('InviteWithdraw.account_name_label')"
          :placeholder="$t('InviteWithdraw.account_name_placeholder')"
          required
          :rules="[{ required: true, message: $t('InviteWithdraw.account_name_required') }]"
        />
      </van-cell-group>

      <div class="submit-btn">
        <van-button type="primary" round block native-type="submit" :loading="submitting">
          {{ $t('InviteWithdraw.submit_btn') }}
        </van-button>
      </div>
    </van-form>

    <!-- 银行选择器 -->
    <van-popup v-model:show="showBankPicker" round position="bottom">
      <van-picker
        :columns="bankList"
        @confirm="onBankConfirm"
        @cancel="showBankPicker = false"
      />
    </van-popup>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { showToast } from 'vant'
import originalApi from '../../../utils/originalApi'

const { t } = useI18n()

const submitting = ref(false)
const showBankPicker = ref(false)
const userInfo = ref({})
const bankList = ref([])
const form = ref({
  amount: '',
  bank_id: '',
  account: '',
  account_name: ''
})

const onBankConfirm = ({ selectedOptions }) => {
  form.value.bank_id = selectedOptions[0]?.text || ''
  showBankPicker.value = false
}

const onSubmit = async () => {
  submitting.value = true
  try {
    await originalApi.post('/member/withdrawal', form.value)
    showToast(t('InviteWithdraw.submit_success'))
  } catch (e) {
    // handled by interceptor
  } finally {
    submitting.value = false
  }
}

const loadData = async () => {
  try {
    const [userRes, bankRes] = await Promise.all([
      originalApi.get('/member/get_user_info'),
      originalApi.get('/common/get_sys_bank')
    ])
    userInfo.value = userRes?.data || {}
    bankList.value = (bankRes?.data?.list || bankRes?.data || []).map(b => ({ text: b.name, value: b.id }))
  } catch (e) {
    // handled by interceptor
  }
}

onMounted(loadData)
</script>

<style scoped>
.invite-withdraw {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 20px;
}

.withdraw-header {
  margin: 12px;
  padding: 24px;
  background: linear-gradient(135deg, var(--brand-primary), #ff6b35);
  border-radius: var(--radius-lg);
  color: #fff;
  text-align: center;
}
.balance-label {
  font-size: var(--fs-sm);
  opacity: 0.9;
}
.balance-amount {
  font-size: 36px;
  font-weight: var(--fw-bold);
  margin-top: 8px;
}

.submit-btn {
  padding: 20px 16px;
}
</style>
