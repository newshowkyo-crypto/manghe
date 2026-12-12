<template>
  <van-dialog :show="show" :show-confirm-button="false" :close-on-click-overlay="true" @update:show="$emit('close')">
    <template #title><b>📦 {{ $t('wh.ship_title') }}</b></template>
    <div class="sh-body">
      <div class="sh-label">{{ $t('wh.address') }}</div>
      <div v-if="!addresses.length" class="no-address">
        <span>{{ $t('wh.no_address') }}</span>
        <van-button size="small" plain type="primary" @click="addAddress">{{ $t('addressPage.add') }}</van-button>
      </div>
      <van-radio-group v-else v-model="addressId">
        <van-cell v-for="a in addresses" :key="a.id" clickable @click="addressId = a.id">
          <template #title>
            <span>{{ a.consignee }} · {{ a.mobile }}</span>
            <div class="addr-detail">{{ a.province }} {{ a.city }} {{ a.detail }} ({{ a.postcode }})</div>
          </template>
          <template #right-icon><van-radio :name="a.id" /></template>
        </van-cell>
      </van-radio-group>
      <div class="sh-fee" v-if="fee !== null">{{ $t('wh.freight') }}: <b>{{ fee === 0 ? 'GRATIS' : fmt(fee) }}</b></div>
      <div style="font-size: 12px; margin: 4px 0 8px">
        <router-link style="color: var(--info)" to="/info/protocol/purchase_shipping">{{ $t('wh.legal_link') }}</router-link>
      </div>
      <van-button type="primary" block :loading="loading" @click="ship">{{ $t('wh.ship_confirm') }}</van-button>
      <div class="sh-label" v-if="labelNo">{{ $t('wh.label') }}: {{ labelNo }} — <button type="button" class="track-link" @click="track">{{ $t('wh.track') }}</button></div>
    </div>
  </van-dialog>
</template>

<script>
// MX 发货（任务卡 K03 / M6）：地址下拉 + 运费（包邮门槛）+ shipping_request + 轨迹入口
import api, { userFacingMsg } from '../../utils/api'
import originalApi from '../../utils/originalApi'
import { showToast } from 'vant'
import { fmtMinor } from '../../utils/money' // L01：补 F02 漏导入

export default {
  name: 'ShipDialog',
  props: ['show', 'prize'],
  emits: ['close', 'success'],
  data() { return { addresses: [], addressId: null, fee: null, loading: false, labelNo: '', shippingId: '' } },
  watch: {
    show(v) {
      if (v) {
        this.labelNo = ''
        this.loadAddresses()
        this.calcFee()
      }
    },
  },
  methods: {
    fmt(cents) { return fmtMinor(cents) },
    async loadAddresses() {
      try {
        const res = await originalApi.get('/member/my_address')
        this.addresses = Array.isArray(res) ? res : (res?.list || [])
        if (this.addresses.length) this.addressId = this.addresses[0].id
      } catch (e) { /* interceptor */ }
    },
    async calcFee() {
      // 奖品价值 ≥ MX$500 免运费（J19 规则；本地按 value_basis 预估，提交以服务端为准）
      const v = this.prize ? this.prize.value_basis : 0
      this.fee = v >= 50000 ? 0 : 12000
    },
    addAddress() { this.$router.push('/address/edit') },
    async ship() {
      if (!this.addressId) { showToast(this.$t('wh.no_address')); return }
      this.loading = true
      try {
        const r = await api.post('/prize/shipping_request', { user_goods_id: this.prize.prize_id, address_id: this.addressId })
        if (r.code === 200) {
          this.labelNo = r.data.label_no
          this.shippingId = r.data.shipping_id
          showToast(this.$t('wh.ship_ok'))
          this.$emit('success')
        } else {
          showToast(userFacingMsg(r.msg, 'common.operation_fail'))
        }
      } catch (e) { /* interceptor */ }
      this.loading = false
    },
    async track() {
      const r = await api.get(`/prize/shipping/${this.shippingId}/track`)
      if (r.code === 200) showToast((r.data.steps.find((s) => s.current) || {}).state || '')
    },
  },
}
</script>

<style scoped>
.sh-body { padding: 12px 14px 16px; line-height: 1.5; overflow-wrap: anywhere; max-height: min(60dvh, 480px); overflow-y: auto; }
.sh-label { font-size: 13px; font-weight: 600; margin: 8px 0; }
.addr-detail { font-size: 13px; color: var(--text-secondary); }
.no-address { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding: 12px 0; }
.sh-fee { font-size: 15px; padding: 12px; margin: 10px 0; background: var(--bg-muted); border-radius: 10px; }
.track-link { font: inherit; background: none; border: 0; min-height: 44px; color: var(--info); cursor: pointer; }
</style>
