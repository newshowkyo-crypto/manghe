<template><section class="mxpage">
  <h2>Centro de operaciones de infraestructura</h2>

  <el-card class="block" v-loading="loading">
    <template #header><b>KMS / master key</b> (estado y huella — la clave nunca se muestra)</template>
    <el-descriptions v-if="kms" :column="2" border size="small">
      <el-descriptions-item label="Estado">
        <el-tag :type="kms.healthy ? 'success' : 'danger'" size="small">{{ kms.healthy ? 'saludable' : (kms.code || 'error') }}</el-tag>
      </el-descriptions-item>
      <el-descriptions-item label="Key ID">{{ kms.key_id || '—' }}</el-descriptions-item>
      <el-descriptions-item label="Rotación sugerida">{{ kms.rotation_due === null ? '—' : (kms.rotation_due ? 'Sí' : 'No') }}</el-descriptions-item>
      <el-descriptions-item label="Sonda vault">{{ kms.vault_probe || '—' }}</el-descriptions-item>
    </el-descriptions>
  </el-card>

  <el-card class="block">
    <template #header><b>Backup — configuración y restauración</b> (ruta explícita de MX_DB_PATH; DB protegido rechazado)</template>
    <el-form inline label-width="150px">
      <el-form-item label="Directorio"><el-input v-model="bk.backup_path" style="width:280px" /></el-form-item>
      <el-form-item label="Intervalo (h)"><el-input-number v-model="bk.interval_hours" :min="1" :step="1" /></el-form-item>
      <el-form-item label="Retención (días)"><el-input-number v-model="bk.retention_days" :min="1" :step="1" /></el-form-item>
      <el-form-item><el-button type="primary" :loading="savingBk" @click="saveBackup">Guardar</el-button></el-form-item>
    </el-form>
  </el-card>

  <el-card class="block">
    <template #header><b>Despliegue — planes y paquetes</b> (sin agente = pendiente, nunca «ejecutado»)</template>
    <el-alert v-if="!deployAgentConfigured" type="warning" :closable="false" show-icon
      title="Agente de despliegue no configurado — solo se generan paquetes manuales sin ejecutar" />
    <el-alert v-else type="success" :closable="false" show-icon title="Agente de despliegue configurado (server-only)" />
    <div class="hint">Los planes requieren firma de aprobación (HMAC); la ejecución y el rollback siguen el protocolo q-deploy-agent.</div>
  </el-card>

  <el-card class="block">
    <template #header><b>DNS / TLS</b> (sonda y plantilla — el cambio real pertenece al registrador/nginx)</template>
    <el-form inline label-width="130px">
      <el-form-item label="Dominio"><el-input v-model="dnsHost" style="width:220px" /></el-form-item>
      <el-form-item><el-button :loading="probing" @click="probeDns">Sonda DNS</el-button></el-form-item>
    </el-form>
    <div v-if="dnsResult" class="hint">{{ dnsResult }}</div>
  </el-card>
</section></template>
<script setup>
import { ref, onMounted } from 'vue'
import api from '../../utils/api'

const loading = ref(false)
const kms = ref(null)
const bk = ref({ backup_path: '', interval_hours: 6, retention_days: 14 })
const savingBk = ref(false)
const deployAgentConfigured = ref(false)
const dnsHost = ref('')
const probing = ref(false)
const dnsResult = ref('')

const load = async () => {
  loading.value = true
  try { const r = await api.get('/infra/kms'); kms.value = r.data } catch (e) { /* interceptor */ }
  try { const r = await api.get('/infra/backup'); bk.value = { ...bk.value, ...r.data } } catch (e) { /* interceptor */ }
  try { const r = await api.get('/infra/agent'); deployAgentConfigured.value = !!r.data.configured } catch (e) { /* interceptor */ }
  loading.value = false
}
const saveBackup = async () => {
  savingBk.value = true
  try { await api.post('/infra/backup', bk.value) } catch (e) { /* interceptor */ }
  savingBk.value = false
}
const probeDns = async () => {
  probing.value = true
  try {
    const r = await api.post('/infra/dns-probe', { host: dnsHost.value })
    const d = r.data
    dnsResult.value = d.resolved ? ('Resuelto: ' + JSON.stringify(d.records)) : ('No resuelto (' + (d.code || '?') + ') — sonda informativa, el cambio real es del registrador')
  } catch (e) { /* interceptor */ }
  probing.value = false
}
onMounted(load)
</script>
<style scoped>
.mxpage { padding: 16px; }
.block { margin-bottom: 16px; }
.hint { color: #909399; font-size: 12px; }
</style>
