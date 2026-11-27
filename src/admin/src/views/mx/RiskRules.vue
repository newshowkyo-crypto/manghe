<template>
  <div class="risk-rules">
    <el-card>
      <template #header><b>Umbrales de riesgo MX</b> (nuevas cuentas / misma fuente / reciclaje anómalo)</template>
      <el-form label-width="220px" style="max-width: 640px">
        <el-form-item label="Ratio retiro/recarga"><el-input-number v-model="th.first_withdraw_ratio" :step="0.05" :min="0.1" :max="2" /></el-form-item>
        <el-form-item label="Días como nuevo"><el-input-number v-model="th.new_member_days" :min="1" :max="30" /></el-form-item>
        <el-form-item label="Límite cuentas misma fuente"><el-input-number v-model="th.same_source_limit" :min="2" :max="20" /></el-form-item>
        <el-form-item label="Reciclajes en 24 h"><el-input-number v-model="th.recycle_count_24h" :min="3" :max="100" /></el-form-item>
        <el-form-item label="Ratio reciclaje/apertura"><el-input-number v-model="th.recycle_open_ratio" :step="0.05" :min="0.1" :max="1" /></el-form-item>
        <el-form-item><el-button type="primary" @click="save">Guardar</el-button></el-form-item>
      </el-form>
    </el-card>
    <el-card style="margin-top: 14px">
      <template #header><b>Alertas (no leídas)</b>
        <el-button size="small" style="float:right" @click="unlock">Liberar comisiones vencidas</el-button>
      </template>
      <el-table :data="alerts" size="small">
        <el-table-column prop="type" label="Regla" width="180" />
        <el-table-column prop="level" label="Nivel" width="90" />
        <el-table-column prop="member_id" label="Miembro" width="80" />
        <el-table-column prop="content" label="Detalle" />
        <el-table-column prop="created_at" label="Fecha" width="160" />
      </el-table>
    </el-card>
  </div>
</template>

<script>
import api from '../../utils/api'

export default {
  name: 'RiskRules',
  data() { return { th: {}, alerts: [] } },
  async mounted() {
    try {
      const r = await api.get('/risk/rules'); this.th = r.data.thresholds
      const a = await api.get('/risk/alerts'); this.alerts = a.data.alerts || []
    } catch (e) { /* interceptor */ }
  },
  methods: {
    async save() {
      try {
        await api.post('/risk/rules', this.th)
        this.$message.success('Guardado')
      } catch (e) { /* interceptor */ }
    },
    async unlock() {
      try {
        const r = await api.post('/agency/unlock-due')
        this.$message.success('settled=' + r.data.settled)
        this.load()
      } catch (e) { /* interceptor */ }
    },
    async load() {
      try {
        const r = await api.get('/risk/rules')
        this.th = r.data.thresholds
        const a = await api.get('/risk/alerts')
        this.alerts = a.data.alerts || []
      } catch (e) { /* interceptor */ }
    },
  },
}
</script>
