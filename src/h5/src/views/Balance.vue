<template>
  <div class="balance-page">
    <van-nav-bar :title="$t('balancePage.title')" left-arrow @click-left="$router.back()" />

    <!-- MX 双池（任务卡 K04 / 红线 A1 可视化） -->
    <div class="pool-card open-pool">
      <div class="pool-label">{{ $t('mxpool.open_label') }}<span class="tag">{{ $t('mxpool.not_retirable') }}</span></div>
      <div class="pool-amount">{{ fmt(wallet.balance) }}</div>
      <div class="pool-actions">
        <van-button size="small" type="primary" round to="/pay/mx">{{ $t('mxpool.recharge') }}</van-button>
        <van-button size="small" plain round to="/">{{ $t('mxpool.go_open') }}</van-button>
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

    <!-- N22/G-77：最近流水（两池合并倒序；游客不发请求——/balance 在 needAuth 名单） -->
    <div class="ledger-section">
      <div class="section-title-bar">
        <span class="section-title">{{ $t('balancePage.recent_title') }}</span>
      </div>
      <div class="ledger-list">
        <div class="ledger-row" v-for="row in ledger" :key="row.id">
          <div class="ledger-main">
            <div class="ledger-source">{{ $t('balancePage.source_' + row.source) }}</div>
            <div class="ledger-time">{{ formatTime(row.created_at) }}</div>
          </div>
          <div class="ledger-amount" :class="row.direction === 'credit' ? 'in' : 'out'">
            {{ row.direction === 'credit' ? '+' : '−' }}{{ fmtMinor(row.amount_cents) }}
          </div>
        </div>
        <div class="ledger-empty" v-if="!ledger.length && !ledgerLoading">{{ $t('balancePage.ledger_empty') }}</div>
      </div>
      <div class="ledger-more" v-if="hasMore">
        <van-button size="small" plain round :loading="ledgerLoading" @click="loadLedger">{{ $t('balancePage.load_more') }}</van-button>
      </div>
    </div>

    <van-cell-group inset style="margin-top: 15px">
      <van-cell :title="$t('balancePage.recharge')" is-link to="/pay/mx" />
      <van-cell :title="$t('mxpool.cashout_log')" is-link to="/cashout/log" />
    </van-cell-group>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import api from '../utils/api'
import { fmtMinor, setActiveCurrency } from '../utils/money' // F02

const wallet = ref({ balance: 0, prize_cash: 0, kyc_required_threshold_mx: 200000 })
const ledger = ref([])
const ledgerPage = ref(1)
const hasMore = ref(false)
const ledgerLoading = ref(false)

const fmt = (cents) => fmtMinor(cents) // F02：活动币种（wallet.currency 注入 store）

const formatTime = (iso) => String(iso || '').replace('T', ' ').slice(0, 16)

// N22/G-77：两池合并按 id 倒序，底端「加载更多」带着下一页参数再请求
async function loadLedger() {
  ledgerLoading.value = true
  try {
    const r = await api.get('/member/wallet_ledger', { params: { page: ledgerPage.value, limit: 20 } })
    const list = (r.data && r.data.list) || []
    ledger.value = ledger.value.concat(list)
    hasMore.value = list.length >= 20 && ledger.value.length < (r.data.total || 0)
    ledgerPage.value += 1
  } catch (e) { /* 拦截器处理 */ }
  ledgerLoading.value = false
}

onMounted(async () => {
  try {
    const w = await api.get('/member/wallet')
    if (w.data && w.data.currency) setActiveCurrency(w.data.currency) // F02：全局币种注入
    wallet.value = w.data
  } catch (e) {}
  // /balance 在 needAuth 名单：游客到不了这里；再判一次以免名单被改动时游客发请求
  const token = localStorage.getItem('token')
  if (token) loadLedger()
})
</script>

<style scoped>
.balance-page { min-height: 100vh; background: var(--bg-subtle); }
.pool-card { border-radius: 16px; padding: 18px; margin: 12px; color: var(--text-primary); background: var(--bg-card-solid); box-shadow: var(--shadow-card); }
.pool-label { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; font-weight: 600; font-size: 14px; }
.tag { color: var(--brand-primary-text); background: var(--brand-primary-light); border-radius: 6px; padding: 4px 8px; font-size: 12px; }
.pool-amount { font-size: clamp(24px, 7vw, 32px); font-weight: 750; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; margin: 8px 0 14px; }
.retirable .pool-amount { color: var(--success); }
.pool-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.pool-actions .van-button { flex: 1 1 100px; font-size: 14px; min-height: 44px; }
.kyc-hint { font-size: 13px; line-height: 1.5; color: var(--text-secondary); margin-top: 10px; }
.section-title-bar { padding: 12px 16px 4px; }
.section-title { font-size: 15px; font-weight: 700; color: var(--text-primary); }
.ledger-list { margin: 0 12px; background: var(--bg-card-solid); border-radius: 12px; box-shadow: var(--shadow-card); overflow: hidden; }
.ledger-row { gap: 10px; flex-wrap: wrap; overflow-wrap: anywhere; display: flex; align-items: center; justify-content: space-between; padding: 12px 16px; border-bottom: 1px solid var(--divider); }
.ledger-row:last-child { border-bottom: none; }
.ledger-source { font-size: 14px; color: var(--text-primary); }
.ledger-time { font-size: 12px; color: var(--text-secondary); margin-top: 2px; }
.ledger-amount { font-size: 14px; font-weight: 700; font-variant-numeric: tabular-nums; }
.ledger-amount.in { color: var(--success); }
.ledger-amount.out { color: var(--text-primary); }
.ledger-empty { padding: 20px 16px; text-align: center; font-size: 13px; color: var(--text-secondary); }
.ledger-more { text-align: center; padding: 10px 0 4px; min-height: 44px; display: flex; align-items: center; justify-content: center; }
</style>
