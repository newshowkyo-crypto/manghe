<template>
  <div class="maintenance-br">
    <div class="box">
      <div class="icon">🛠️</div>
      <!-- E01：通用维护文案（任意未开放国家）；BR 保留专属双语告知 -->
      <h1>{{ t.region_title }}</h1>
      <p class="sub">{{ t.region_sub }}</p>
      <hr />
      <h2>Estamos trabajando en tu región</h2>
      <p class="sub">Sitio en mantenimiento para Brasil. Pronto volveremos con novedades.</p>
      <!-- （此前此处有一行 v-if="false" 的 <el-button> 死标签：H5 未引入 Element Plus，每次进入页面都会报组件解析失败） -->
      <van-button plain type="primary" class="btn" to="/">{{ es.back_home }}</van-button>
    </div>
  </div>
</template>

<script>
// 区域维护页（J21 巴西隔离 / E01 开放白名单：未开放国家统一落此页）
import { i18n } from '../../utils/i18n'

export default {
  name: 'MaintenanceBr',
  computed: {
    es() { return { back_home: i18n.global.t('fair.back_home') } },
    t() {
      return {
        region_title: i18n.global.t('maintenance.region_title'),
        region_sub: i18n.global.t('maintenance.region_sub'),
      }
    },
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
