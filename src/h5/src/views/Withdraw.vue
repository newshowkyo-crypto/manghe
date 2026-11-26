<template>
  <div class="withdraw-page">
    <van-nav-bar :title="$t('Withdraw.wallet_title')" left-arrow @click-left="$router.back()" />
    <div class="balance-info">
      <div class="label">{{ $t('Withdraw.available_wallet') }}</div>
      <div class="amount">{{ formatOrderMoney(balance.balance,balance) }}</div>
    </div>
    <van-cell-group inset style="margin-top: 15px">
      <van-field v-model="amount" type="number" :disabled="!!pending" :label="$t('Withdraw.withdraw_amount_label')" :placeholder="$t('Withdraw.withdraw_amount_placeholder')" />
      <van-field :label="$t('Withdraw.bank_id_label')"><template #input><van-radio-group v-model="bankId" :disabled="!!pending"><van-radio v-for="bank in banks" :key="bank.id" :name="bank.id">{{ bank.bank_name }} ····{{ bank.account_tail }}</van-radio></van-radio-group></template></van-field>
      <van-empty v-if="!banks.length && !loading" :description="$t('Withdraw.no_owned_bank')" />
    </van-cell-group>
    <div style="padding: 20px">
      <van-button type="danger" block round :loading="submitting" :disabled="!bankId || loading" @click="handleWithdraw">{{ pending?$t('common.retry'):$t('Withdraw.apply_withdraw') }}</van-button>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { showToast } from 'vant'
import api from '../utils/api'
import {formatOrderMoney} from '../utils/shopMoney'

const { t } = useI18n()

const balance = ref({})
const amount = ref('')
const bankId = ref('')
const banks=ref([]),loading=ref(true),submitting=ref(false),pending=ref(null),intentKey='v6-wallet-withdrawal-intent'

onMounted(async () => {
  try {
    const res = await api.get('/member/balance')
    if(res.code!==200)throw Error('Balance failed');balance.value = res.data
    const list=await api.get('/member/withdrawal_banks');if(list.code!==200)throw Error('Banks failed');banks.value=list.data;bankId.value=list.data[0]?.id || ''
    const saved=JSON.parse(sessionStorage.getItem(intentKey)||'null');if(saved?.request_id){pending.value=saved;amount.value=String(saved.amount);bankId.value=saved.bank_id}
  } catch {showToast(t('common.network_error'))}finally{loading.value=false}
})

const handleWithdraw = async () => {
  if(submitting.value)return
  if (!Number.isFinite(Number(amount.value)) || Number(amount.value) <= 0) return showToast(t('Withdraw.invalid_amount_toast'))
  submitting.value=true
  try {
    if(!pending.value){pending.value={amount:Number(amount.value),money_type:'balance',bank_id:bankId.value,request_id:crypto.randomUUID()};sessionStorage.setItem(intentKey,JSON.stringify(pending.value))}
    const res = await api.post('/member/withdrawal',pending.value)
    if (res.code === 200) {
      showToast(t('Withdraw.withdraw_submitted'))
      amount.value = ''
      pending.value=null;sessionStorage.removeItem(intentKey)
      const r = await api.get('/member/balance')
      balance.value = r.data
    } else {
      if([400,404,409].includes(res.code)){pending.value=null;sessionStorage.removeItem(intentKey)}
      showToast(res.msg)
    }
  } catch {showToast(t('common.network_error'))}finally{submitting.value=false}
}
</script>

<style scoped>
.withdraw-page { min-height: 100vh; background: var(--bg-page); }
.balance-info { background: linear-gradient(135deg, var(--c-solid-success), var(--c-solid-primary)); color: #fff; padding: 30px 20px; text-align: center; }
.label { font-size: 14px; }
.amount { font-size: 32px; font-weight: bold; margin-top: 10px; }
</style>
