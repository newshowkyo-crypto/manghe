<template><section class="mxpage">
  <h2>Centro de configuración de lanzamiento</h2>

  <el-card class="block" v-loading="loading">
    <template #header><b>Resumen de readiness</b> (misma fuente que CLI)</template>
    <el-tag v-if="dash" :type="dash.summary === 'ok' ? 'success' : 'danger'">{{ dash.summary.toUpperCase() }}</el-tag>
    <el-table v-if="dash" :data="dash.checks" size="small" style="margin-top:12px">
      <el-table-column prop="id" label="Chequeo" width="140" />
      <el-table-column prop="status" label="Estado" width="110">
        <template #default="{ row }">
          <el-tag :type="row.status === 'ok' ? 'success' : (row.status === 'gate' ? 'warning' : 'danger')" size="small">{{ row.status }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="reason_count" label="Detalles" />
    </el-table>
    <el-table v-if="dash" :data="dash.gates" size="small" style="margin-top:12px">
      <el-table-column prop="id" label="Gate" width="90" />
      <el-table-column prop="state" label="Estado" width="140">
        <template #default="{ row }">
          <el-tag :type="row.state === 'AUTHORIZED' ? 'success' : (row.state === 'READY' ? 'warning' : 'info')" size="small">{{ row.state }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="blocked" label="Bloqueos" width="110" />
    </el-table>
  </el-card>

  <el-card class="block">
    <template #header><b>Inventario de configuración</b> (92 claves · estado y visibilidad)</template>
    <el-table :data="inventory" size="small" :default-sort="{ prop: 'domain' }">
      <el-table-column prop="key" label="Clave" width="220" sortable />
      <el-table-column prop="domain" label="Dominio" width="130" sortable />
      <el-table-column prop="state" label="Estado" width="180">
        <template #default="{ row }">
          <el-tag :type="stateTag(row.state)" size="small">{{ row.state }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="visibility" label="Visibilidad" width="120" />
      <el-table-column prop="restart_required" label="Requiere reinicio" width="150">
        <template #default="{ row }">{{ row.restart_required ? 'Sí' : 'No' }}</template>
      </el-table-column>
    </el-table>
  </el-card>

  <el-card class="block">
    <template #header><b>Proveedores — estado por grupo</b></template>
    <div v-for="(g, name) in providers" :key="name" style="margin-bottom:10px">
      <b>{{ name }}</b>
      <el-tag :type="g.active ? 'success' : 'info'" size="small" style="margin:0 8px">{{ g.active ? 'activo' : 'inactivo' }}</el-tag>
      <el-tag v-if="g.mock" type="warning" size="small">MOCK</el-tag>
      <span v-if="g.missing && g.missing.length" class="hint">faltan: {{ g.missing.join(', ') }}</span>
    </div>
  </el-card>
</section></template>
<script setup>
import { ref, onMounted } from 'vue'
import api from '../../utils/api'
import { ElMessage } from 'element-plus'

const dash = ref(null)
const inventory = ref([])
const providers = ref({})
const loading = ref(false)

const stateTag = (s) => ({
  verified: 'success', configured: 'primary', pending_verification: 'warning',
  invalid_format: 'danger', restart_required: 'warning', revoked: 'danger', unconfigured: 'info',
}[s] || 'info')

const load = async () => {
  loading.value = true
  try {
    const r1 = await api.get('/config/center/readiness'); dash.value = r1.data
  } catch (e) { /* interceptor */ }
  try {
    const r2 = await api.get('/config/center'); inventory.value = r2.data.items || []
  } catch (e) { /* interceptor */ }
  try {
    const r3 = await api.get('/config/center/providers'); providers.value = r3.data.groups || {}
  } catch (e) { /* interceptor */ }
  loading.value = false
}
onMounted(load)
</script>
<style scoped>
.mxpage { padding: 16px; }
.block { margin-bottom: 16px; }
.hint { color: #909399; font-size: 12px; margin-left: 8px; }
</style>
