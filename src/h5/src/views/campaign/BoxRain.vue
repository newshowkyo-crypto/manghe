<template>
  <div class="br-page">
    <van-nav-bar :title="$t('nav.box_rain')" left-arrow @click-left="$router.back()" />
    <div class="br-body">
      <p>🏢 Cae una lluvia de cajas gratis en cada hora en punto. ¡20 disponibles por ronda, primero en llegar gana!</p>
      <van-button type="primary" block :loading="loading" @click="claim">Reclamar ahora</van-button>
      <p class="res" role="status" v-if="msg">{{ msg }}</p>
    </div>
  </div>
</template>

<script>
import api from '../../utils/api'
import { fmtMinor } from '../../utils/money' // N33：金额经币种格式化

export default {
  name: 'BoxRain',
  data() { return { loading: false, msg: '' } },
  methods: {
    fmtMinor,
    async claim() {
      this.loading = true
      try {
        const r = await api.post('/campaign/box_rain/claim')
        this.msg = r.data && r.data.ok
          ? '¡Caja obtenida! ' + fmtMinor(r.data.granted) + ' creditados'
          : (r.data && r.data.reason === 'round_empty' ? 'Ronda agotada — espera la próxima hora' : 'Ya reclamaste esta ronda')
      } catch (e) { /* interceptor */ }
      this.loading = false
    },
  },
}
</script>

<style scoped>
.br-page { min-height: 100vh; background: var(--bg-page); }
.br-body { padding: 18px; margin: 12px; border-radius: 16px; background: var(--bg-card-solid); line-height: 1.6; font-size: 15px; color: var(--text-primary); }
.br-body .van-button { margin-top: 16px; }
.res { margin-top: 12px; font-weight: 700; color: var(--success); }
</style>
