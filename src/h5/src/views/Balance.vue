<template>
  <div class="balance-page">
    <van-nav-bar :title="$t('balancePage.title')" left-arrow @click-left="$router.back()" />
    <div class="balance-card">
      <div class="label">{{ $t('balancePage.available_balance') }}</div>
      <div class="amount">{{ $formatCurrency(balance.balance || 0, { divideBy100: false }) }}</div>
      <div class="sub">{{ $t('balancePage.freeze_label') }}: {{ $formatCurrency(balance.freeze_balance || 0, { divideBy100: false }) }} | {{ $t('balancePage.integral_label') }}: {{ balance.integral || 0 }}</div>
    </div>
    <van-cell-group inset style="margin-top: 15px">
      <van-cell :title="$t('balancePage.fund_record')" is-link />
      <van-cell :title="$t('balancePage.recharge')" is-link />
    </van-cell-group>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import api from '../utils/api'

const balance = ref({})

onMounted(async () => {
  try {
    const res = await api.get('/member/balance')
    balance.value = res.data
  } catch (e) {}
})
</script>

<style scoped>
.balance-page { min-height: 100vh; }
.balance-card {
  background: linear-gradient(135deg, #ee0a24, #f5a623);
  color: #fff;
  padding: 30px 20px;
  text-align: center;
}
.label { font-size: 14px; opacity: 0.8; }
.amount { font-size: 32px; font-weight: bold; margin: 10px 0; }
.sub { font-size: 12px; opacity: 0.7; }
</style>
