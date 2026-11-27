<template>
  <div class="mx-rates">
    <el-card>
      <template #header><b>Tasas de reciclaje por categoría (bps)</b> (con historial; sincronizar aplica a todo el catálogo MX)</template>
      <el-form label-width="180px" style="max-width: 520px">
        <el-form-item v-for="(label, key) in LABELS" :key="key" :label="label">
          <el-input-number v-model="rates[key]" :min="8000" :max="9200" :step="100" />
          <span class="hint">{{ (rates[key] / 100).toFixed(2) }}%</span>
        </el-form-item>
        <el-form-item>
          <el-button type="primary" :loading="saving" @click="save">Guardar</el-button>
          <el-button :loading="refreshing" @click="refresh">Sincronizar al catálogo</el-button>
        </el-form-item>
      </el-form>
    </el-card>
  </div>
</template>

<script>
import api from '../../utils/api'

const LABELS = { digital: 'Digital', dropship: 'Envío por proveedor', stock: 'Almacén propio', cash_direct: 'Efectivo directo (9000)' }

export default {
  name: 'MxRecycleRates',
  data() { return { rates: { digital: 9200, dropship: 8500, stock: 8000, cash_direct: 9000 }, LABELS, saving: false, refreshing: false } },
  async mounted() {
    try { const r = await api.get('/recycle/rates/list'); this.rates = r.data.rates } catch (e) { /* interceptor */ }
  },
  methods: {
    async save() {
      this.saving = true
      try { await api.post('/recycle/rates/update', { rates: this.rates }); this.$message.success('Guardado (con historial)') } catch (e) { /* interceptor */ }
      this.saving = false
    },
    async refresh() {
      this.refreshing = true
      try { const r = await api.post('/recycle/rates/refresh', {}); this.$message.success(`Sincronizados: ${r.data.refreshed}`) } catch (e) { /* interceptor */ }
      this.refreshing = false
    },
  },
}
</script>

<style scoped>
.hint { color: #999; font-size: 12px; margin-left: 8px; }
</style>
