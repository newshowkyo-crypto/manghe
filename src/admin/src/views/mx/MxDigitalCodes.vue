<template>
  <div class="mx-digital-codes">
    <el-card>
      <template #header><b>Códigos digitales — Inventario real</b> (solo códigos de proveedor en producción; seed_pool es material de prueba)</template>
      <div class="hint" style="margin-bottom:8px">El goods_id del CSV es el id del slot (blind_box_goods.id), no el id del premio (goods).</div>
      <el-table :data="stock" v-loading="loading" size="small">
        <el-table-column prop="goods_id" label="SKU" width="80" />
        <el-table-column prop="name" label="Producto" min-width="160" />
        <el-table-column label="Reales disponibles" width="150">
          <template #default="{ row }">
            <span :style="{ color: row.real_available > 0 ? '#16a34a' : '#dc2626', fontWeight: 700 }">{{ row.real_available }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="seed_available" label="seed_pool (pruebas)" width="140" />
      </el-table>
      <div class="hint">Un SKU sin códigos reales rechazará el canje en producción (poza vacía, 503). Importa el CSV del proveedor antes del lanzamiento.</div>
    </el-card>

    <el-card style="margin-top: 12px">
      <template #header><b>Importar códigos (CSV)</b> — formato: goods_id,vendor,code (primera línea opcional; idempotente)</template>
      <el-input v-model="csv" type="textarea" :rows="8" placeholder="501,steam,XXXX-YYYY&#10;501,steam,ZZZZ-WWWW" />
      <div style="margin-top: 10px; display: flex; gap: 8px; align-items: center">
        <el-button :loading="loading2" @click="run(true)">Probar (dry-run)</el-button>
        <el-button type="primary" :loading="loading2" @click="run(false)">Importar</el-button>
        <span v-if="result" class="result">{{ result }}</span>
      </div>
    </el-card>
  </div>
</template>

<script>
// 数字码库存/导入（L07 工具的后台入口：POST /admin/digital_codes/import + GET stock）
import api from '../../utils/api'

export default {
  name: 'MxDigitalCodes',
  data() { return { stock: [], csv: '', loading: false, loading2: false, result: '' } },
  async mounted() { this.load() },
  methods: {
    async load() {
      this.loading = true
      try {
        const r = await api.get('/digital_codes/stock')
        this.stock = (r.data && r.data.items) || []
      } catch (e) { /* interceptor */ }
      this.loading = false
    },
    async run(dryRun) {
      if (!this.csv.trim()) return
      this.loading2 = true
      this.result = ''
      try {
        const r = await api.post('/digital_codes/import', { csv: this.csv, dry_run: dryRun })
        if (r.code === 200) {
          const d = r.data
          this.result = `${dryRun ? '(dry-run) ' : ''}total=${d.total} insertados=${d.inserted} duplicados=${d.dup} inválidos=${d.bad_rows} · inventario real=${d.real_stock_total}`
          if (!dryRun) this.load()
        } else {
          this.result = '✘ ' + r.msg
        }
      } catch (e) { this.result = '✘ ' + (e.message || e) }
      this.loading2 = false
    },
  },
}
</script>

<style scoped>
.hint { color: #d97706; font-size: 12px; margin-top: 8px; }
.result { font-size: 13px; color: #16a34a; }
</style>
