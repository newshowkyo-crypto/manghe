<template>
  <van-dialog :show="show" :show-confirm-button="false" :close-on-click-overlay="false" @update:show="$emit('close')">
    <template #title><b>🎟️ {{ $t('wh.redeem_title') }}</b></template>
    <div class="rd-body">
      <template v-if="!code">
        <p class="rd-note">{{ $t('wh.redeem_note') }}</p>
        <van-button type="primary" block :loading="loading" @click="redeem">{{ $t('wh.redeem_get') }}</van-button>
      </template>
      <template v-else>
        <div class="code-box">{{ code }}</div>
        <div class="rd-line"><span>{{ $t('wh.vendor') }}: {{ vendor }}</span></div>
        <van-button size="small" plain block @click="copy">{{ $t('common.copy') }}</van-button>
      </template>
    </div>
  </van-dialog>
</template>

<script>
// 数字品领码（任务卡 K03 / M6 / 红线 A7）：redeem → 码大字展示 + 复制；409 已发提示
import api, { userFacingMsg } from '../../utils/api'
import { showToast } from 'vant'

export default {
  name: 'RedeemDialog',
  props: ['show', 'prize'],
  emits: ['close', 'success'],
  data() { return { loading: false, code: '', vendor: '' } },
  methods: {
    async redeem() {
      this.loading = true
      try {
        const r = await api.post('/prize/redeem_digital', { user_goods_id: this.prize.prize_id })
        if (r.code === 200) {
          this.code = r.data.code
          this.vendor = r.data.vendor
          this.$emit('success')
        } else {
          showToast(userFacingMsg(r.msg, 'common.operation_fail'))
          if (r.code === 409) this.$emit('close')
        }
      } catch (e) { /* interceptor */ }
      this.loading = false
    },
    copy() {
      if (navigator.clipboard) navigator.clipboard.writeText(this.code)
      showToast(this.$t('common.copy_success'))
    },
  },
}
</script>

<style scoped>
.rd-body { overflow-wrap: anywhere; line-height: 1.5; padding: 14px 18px 18px; text-align: center; }
.rd-note { font-size: 13px; color: var(--text-secondary); margin-bottom: 12px; }
.code-box { user-select: all; font-family: monospace; font-size: 19px; letter-spacing: 1px; background: var(--bg-muted); padding: 14px; border-radius: 10px; margin-bottom: 8px; }
.rd-line { font-size: 12px; color: var(--text-secondary); margin-bottom: 10px; }
</style>
