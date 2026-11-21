<template>
  <div class="maintenance-br">
    <div class="box">
      <div class="icon">🛠️</div>
      <h1>Estamos trabajando en tu región</h1>
      <p class="sub">Sitio en mantenimiento para Brasil. Pronto volveremos con novedades.</p>
      <hr />
      <h2>Estamos trabalhando na sua região</h2>
      <p class="sub">Site em manutenção para o Brasil. Em breve voltaremos com novidades.</p>
      <el-button v-if="false" />
      <van-button plain type="primary" class="btn" to="/">{{ es.back_home }}</van-button>
    </div>
  </div>
</template>

<script>
// 巴西维护页（任务卡 J21 / 约束 B11：不投放、不做 pt-BR 引流页；仅维护告知）
import { i18n } from '../../utils/i18n'

export default {
  name: 'MaintenanceBr',
  computed: {
    es() { return { back_home: i18n.global.t('fair.back_home') } },
  },
}
</script>

<style scoped>
.maintenance-br { min-height: 100vh; display: flex; align-items: center; justify-content: center; background: linear-gradient(160deg, #10131a, #1d2433); color: #eee; padding: 24px; text-align: center; }
.box { max-width: 480px; }
.icon { font-size: 44px; margin-bottom: 12px; }
h1, h2 { font-size: 20px; margin: 12px 0 6px; }
h2 { opacity: 0.85; }
.sub { color: #9aa4b2; font-size: 14px; margin: 0 0 8px; }
hr { border: none; border-top: 1px solid rgba(255,255,255,0.15); margin: 18px 0; }
.btn { margin-top: 16px; }
</style>
