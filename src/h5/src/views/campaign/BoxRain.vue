<template>
  <div class="br-page">
    <van-nav-bar title="Lluvia de cajas" left-arrow @click-left="$router.back()" />
    <div class="br-body">
      <p>🏢 Cae una lluvia de cajas gratis en cada hora en punto. ¡20 disponibles por ronda, primero en llegar gana!</p>
      <van-button type="danger" block :loading="loading" @click="claim">Reclamar ahora</van-button>
      <p class="res" v-if="msg">{{ msg }}</p>
    </div>
  </div>
</template>

<script>
import api from '../../utils/api'

export default {
  name: 'BoxRain',
  data() { return { loading: false, msg: '' } },
  methods: {
    async claim() {
      this.loading = true
      try {
        const r = await api.post('/campaign/box_rain/claim')
        this.msg = r.data && r.data.ok
          ? '¡Caja obtenida! MX$99 creditados'
          : (r.data && r.data.reason === 'round_empty' ? 'Ronda agotada — espera la próxima hora' : 'Ya reclamaste esta ronda')
      } catch (e) { /* interceptor */ }
      this.loading = false
    },
  },
}
</script>

<style scoped>
.br-page { min-height: 100vh; background: var(--bg-page); }
.br-body { padding: 16px; font-size: 14px; color: var(--text-primary); }
.res { margin-top: 12px; font-weight: 700; color: var(--success); }
</style>
