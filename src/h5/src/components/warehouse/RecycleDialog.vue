<template>
  <van-dialog :show="show" :show-confirm-button="false" :close-on-click-overlay="true" @update:show="$emit('close')">
    <template #title><b>♻️ {{ $t('wh.recycle_title') }}</b></template>
    <div class="rc-body" v-if="prize">
      <div class="rc-line"><span>{{ $t('wh.item') }}</span><b>{{ prize.goods_name }}</b></div>
      <div class="rc-line"><span>{{ $t('wh.value_basis') }}</span><b>{{ fmt(prize.value_basis) }}</b></div>
      <div class="rc-line"><span>{{ $t('wh.rate') }}</span><b>{{ (prize.rate * 100).toFixed(0) }}%</b></div>
      <div class="rc-line total"><span>{{ $t('wh.cashout') }}</span><b>{{ fmt(prize.cashout) }}</b></div>
      <van-button type="success" block :loading="loading" @click="confirm">{{ $t('wh.recycle_confirm') }}</van-button>
    </div>
  </van-dialog>
</template>

<script>
// 回购确认（任务卡 K03 / M3）：报价明细 → POST /api/recycle（prize_cash 入账）
import api, { userFacingMsg } from '../../utils/api'
import { showToast } from 'vant'
import { fmtMinor } from '../../utils/money' // L01：补 F02 漏导入（script 调用 fmtMinor 会 ReferenceError）

export default {
  name: 'RecycleDialog',
  props: ['show', 'prize'],
  emits: ['close', 'success'],
  data() { return { loading: false } },
  methods: {
    fmt(cents) { return fmtMinor(cents) }, // F02：统一千分位（原 toFixed 无分隔符）
    async confirm() {
      this.loading = true
      try {
        const r = await api.post('/recycle', { items: [{ user_goods_id: this.prize.prize_id }] })
        if (r.code === 200) {
          showToast('+' + this.fmt(r.data.prize_cash_added) + ' → saldo retirable')
          this.$emit('success')
          this.$emit('close')
        } else {
          showToast(userFacingMsg(r.msg, 'common.operation_fail'))
        }
      } catch (e) { /* interceptor */ }
      this.loading = false
    },
  },
}
</script>

<style scoped>
.rc-body { padding: 12px 18px 18px; }
.rc-line { display: flex; justify-content: space-between; font-size: 14px; line-height: 1.5; padding: 8px 0; gap: 12px; }
.rc-line b { text-align: end; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.rc-line.total { border-top: 1px dashed var(--border-color-strong); margin-top: 6px; padding-top: 10px; font-size: 15px; }
.rc-line.total b { color: var(--success); }
.van-button { margin-top: 12px; }
</style>
