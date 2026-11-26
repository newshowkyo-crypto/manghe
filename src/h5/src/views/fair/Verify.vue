<template>
  <div class="fair-verify">
    <van-nav-bar :title="$t('fair.verify_title')" left-arrow @click-left="$router.back()" />
    <div class="content">
      <van-field
        v-model="openId"
        :label="$t('fair.verify_input')"
        :placeholder="'F...'"
        clearable
        @keyup.enter="doVerify"
      />
      <van-button type="primary" block class="btn" :loading="loading" @click="doVerify">
        {{ $t('fair.verify_btn') }}
      </van-button>

      <div v-if="r" class="result">
        <van-cell-group inset>
          <van-cell :title="$t('fair.server_seed')" :label="r.roll.server_seed || '—'" />
          <van-cell v-if="!r.roll.seed_retired" :title="$t('fair.seed_retired_active')" />
          <van-cell :title="$t('fair.client_seed')" :value="r.roll.client_seed" />
          <van-cell :title="$t('fair.nonce')" :value="String(r.roll.nonce)" />
          <van-cell :title="$t('fair.ticket')" :value="String(r.roll.ticket_computed)" />
          <van-cell v-if="r.hit" :title="$t('fair.hit')"
            :value="`${r.hit.goods_name} (${pct(r.hit.odds_bps)})`" />
          <van-cell :title="$t('fair.match')">
            <template #value>
              <span :class="r.match ? 'ok' : 'fail'">
                {{ r.match ? $t('fair.match_ok') : $t('fair.match_fail') }}
              </span>
            </template>
          </van-cell>
        </van-cell-group>
      </div>
    </div>
  </div>
</template>

<script>
import api, { userFacingMsg } from '../../utils/api'

export default {
  name: 'FairVerify',
  data() {
    return { openId: this.$route.query.open_id || '', r: null, loading: false }
  },
  mounted() {
    if (this.openId) this.doVerify()
  },
  methods: {
    async doVerify() {
      if (!this.openId) return
      this.loading = true
      try {
        const res = await api.get('/fair/verify', { params: { open_id: this.openId.trim() } })
        this.r = res.code === 200 ? res.data : null
        if (!this.r) this.$toast(userFacingMsg(res.msg, 'fair.error_not_found'))
      } catch (e) {
        this.$toast(this.$t('fair.error_not_found'))
      } finally {
        this.loading = false
      }
    },
    pct(bps) {
      return (Number(bps || 0) / 100).toFixed(2) + '%'
    },
  },
}
</script>

<style scoped>
.fair-verify { min-height: 100vh; background: var(--bg-subtle); }
.content { padding: 12px; }
.btn { margin-top: 12px; }
.result { margin-top: 16px; }
.ok { color: var(--success); font-weight: 600; }
.fail { color: var(--danger); font-weight: 600; }
</style>
