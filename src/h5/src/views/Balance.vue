<template>
  <div class="balance-page">
    <van-nav-bar :title="$t('balancePage.title')" left-arrow @click-left="$router.back()" />

    <!-- MX 双池（任务卡 K04 / 红线 A1 可视化） -->
    <div class="pool-card open-pool">
      <div class="pool-label">{{ $t('mxpool.open_label') }}<span class="tag">{{ $t('mxpool.not_retirable') }}</span></div>
      <div class="pool-amount">{{ fmt(wallet.balance) }}</div>
      <div class="pool-actions">
        <van-button size="small" type="danger" round to="/pay/mx">{{ $t('mxpool.recharge') }}</van-button>
        <van-button size="small" plain round to="/shop">{{ $t('mxpool.go_open') }}</van-button>
      </div>
    </div>

    <div class="pool-card retirable">
      <div class="pool-label">{{ $t('mxpool.retirable_label') }}</div>
      <div class="pool-amount">{{ fmt(wallet.prize_cash) }}</div>
      <div class="pool-actions">
        <van-button size="small" type="success" round :disabled="wallet.prize_cash <= 0" @click="$router.push('/cashout')">
          {{ $t('mxpool.withdraw_spei') }}
        </van-button>
      </div>
      <div class="kyc-hint" v-if="wallet.prize_cash > 0">{{ $t('mxpool.kyc_hint') }} (≥ {{ fmt(wallet.kyc_required_threshold_mx) }})</div>
    </div>

    <!-- legacy 余额（元口径，旧玩法） -->
    <div class="balance-card">
      <div class="label">{{ $t('balancePage.available_balance') }}</div>
      <div class="amount">{{ $formatCurrency(balance.balance || 0, { divideBy100: false }) }}</div>
      <div class="sub">{{ $t('balancePage.freeze_label') }}: {{ $formatCurrency(balance.freeze_balance || 0, { divideBy100: false }) }} | {{ $t('balancePage.integral_label') }}: {{ balance.integral || 0 }}</div>
    </div>
    <van-cell-group inset style="margin-top: 15px">
      <van-cell :title="$t('balancePage.fund_record')" is-link />
      <van-cell :title="$t('balancePage.recharge')" is-link to="/pay/mx" />
      <van-cell :title="$t('mxpool.cashout_log')" is-link to="/cashout/log" />
    </van-cell-group>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import api from '../utils/api'
import { fmtMinor, setActiveCurrency } from '../utils/money' // F02

const balance = ref({})
const wallet = ref({ balance: 0, prize_cash: 0, kyc_required_threshold_mx: 200000 })

const fmt = (cents) => fmtMinor(cents) // F02：活动币种（wallet.currency 注入 store）

onMounted(async () => {
  try {
    const res = await api.get('/member/balance')
    balance.value = res.data
  } catch (e) {}
  try {
    const w = await api.get('/member/wallet')
    if (w.data && w.data.currency) setActiveCurrency(w.data.currency) // F02：全局币种注入
    wallet.value = w.data
  } catch (e) {}
})
</script>

<style scoped>
.balance-page { min-height: 100vh; background: #f7f8fa; }
.pool-card { border-radius: 12px; padding: 16px; margin: 12px; color: #fff; }
.open-pool { background: linear-gradient(160deg, #ee0a24, #ff6034); }
.retirable { background: linear-gradient(160deg, #16a34a, #22c55e); }
.pool-label { font-size: 13px; opacity: .92; }
.tag { background: rgba(0,0,0,.25); border-radius: 999px; padding: 2px 8px; font-size: 11px; margin-left: 6px; }
.pool-amount { font-size: 28px; font-weight: 800; margin: 6px 0 10px; }
.pool-actions { display: flex; gap: 8px; }
.kyc-hint { font-size: 11px; opacity: .85; margin-top: 8px; }
.balance-card {
  background: var(--bg-card-solid);
  color: var(--text-primary);
  padding: 14px;
  border-radius: 12px;
  margin: 0 12px;
  text-align: center;
}
.label { font-size: 14px; opacity: 0.8; }
.amount { font-size: 26px; font-weight: bold; margin: 10px 0; }
.sub { font-size: 12px; opacity: 0.7; }
</style>
