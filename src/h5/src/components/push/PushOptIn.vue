<template>
  <van-dialog :show="show" :show-confirm-button="false" :close-on-click-overlay="true" @update:show="$emit('close')">
    <template #title><b>🔔 {{ $t('push.title') }}</b></template>
    <div class="po-body">
      <p class="po-note">{{ $t('push.note') }}</p>
      <van-button type="primary" block :loading="loading" @click="subscribe">{{ $t('push.enable') }}</van-button>
      <button class="po-skip" @click="$emit('close')">{{ $t('push.later') }}</button>
    </div>
  </van-dialog>
</template>

<script>
// 推送订阅引导（任务卡 K11 / B07）：web-push 订阅（MOCK 态 vapid-key=null 显示提示）
import api from '../../utils/api'
import { showToast } from 'vant'

export default {
  name: 'PushOptIn',
  props: ['show'],
  emits: ['close'],
  data() { return { loading: false } },
  methods: {
    async subscribe() {
      this.loading = true
      try {
        const k = await api.get('/push/vapid-key')
        if (!k.data.public_key) { showToast(this.$t('push.mock_note')); this.$emit('close'); return }
        const perm = await Notification.requestPermission()
        if (perm !== 'granted') { showToast(this.$t('push.denied')); return }
        const reg = await navigator.serviceWorker.ready
        const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: k.data.public_key })
        const json = sub.toJSON()
        await api.post('/push/subscribe', { endpoint: json.endpoint, keys: json.keys })
        showToast(this.$t('push.ok'))
        this.$emit('close')
      } catch (e) {
        showToast(this.$t('push.mock_note'))
      }
      this.loading = false
    },
  },
}
</script>

<style scoped>
.po-body { padding: 14px 18px 18px; }
.po-note { font-size: 14px; line-height: 1.5; color: var(--text-secondary); margin-bottom: 12px; text-align: center; }
.po-skip { width: 100%; min-height: 44px; background: none; border: none; color: var(--text-secondary); margin-top: 10px; font-size: 13px; cursor: pointer; }
</style>
