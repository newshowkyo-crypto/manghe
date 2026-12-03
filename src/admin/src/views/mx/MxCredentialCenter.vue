<template>
  <section class="credential-page" v-loading="loading">
    <div class="hero">
      <div>
        <p class="eyebrow">CONFIGURACIÓN GUIADA</p>
        <h1>Centro de credenciales</h1>
        <p class="intro">Aquí se guardan las cuentas reales de cobros, envíos, SMS, notificaciones y tipo de cambio. Los secretos se cifran automáticamente. Esta pantalla nunca vuelve a mostrar un secreto guardado.</p>
      </div>
      <el-tag type="warning" effect="dark" size="large">Acción protegida</el-tag>
    </div>

    <el-alert class="notice" type="info" :closable="false" show-icon>
      Para guardar o retirar una credencial necesitas volver a confirmar tu contraseña de administrador. Después de guardar, usa “Comprobar” para revisar el formato. La comprobación no hace llamadas reales.
    </el-alert>

    <el-card class="auth-card">
      <el-form inline>
        <el-form-item label="Contraseña de administrador">
          <el-input v-model="confirmPassword" type="password" show-password placeholder="Necesaria para guardar" style="width:260px" />
        </el-form-item>
        <el-button text @click="confirmPassword = ''">Limpiar</el-button>
      </el-form>
    </el-card>

    <div class="group-grid">
      <el-card v-for="group in providerGroups" :key="group.name" class="credential-card">
        <template #header>
          <div class="card-header"><div><b>{{ group.title }}</b><p>{{ group.help }}</p></div><el-tag :type="groupType(group.status)">{{ groupLabel(group.status) }}</el-tag></div>
        </template>
        <div v-for="field in group.fields" :key="field.key" class="field-row">
          <div class="field-copy"><strong>{{ friendly(field.key, field.label) }}</strong><small>{{ field.present ? ('Guardado · ' + (field.masked || 'oculto')) : 'Aún no configurado' }}</small></div>
          <el-input v-model="field.input" :type="isSecret(field) ? 'password' : 'text'" :show-password="isSecret(field)" :placeholder="field.present ? 'Escribe para reemplazar' : 'Pega el valor aquí'" />
          <el-button v-if="field.present" text type="danger" @click="revoke(field.key)">Retirar</el-button>
        </div>
        <div class="card-actions"><el-button type="primary" :loading="groupMessage(group.name)?.saving" @click="saveGroup(group)">Guardar cambios</el-button><el-button :loading="groupMessage(group.name)?.checking" @click="dryRun(group)">Comprobar</el-button></div>
        <el-alert v-if="groupMessage(group.name)?.message" :type="groupMessage(group.name)?.messageType" :closable="false" class="group-message" :title="groupMessage(group.name)?.message" />
      </el-card>
    </div>
  </section>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import api from '../../utils/api'

const loading = ref(false)
const confirmPassword = ref('')
const providerData = ref({})
const channelData = ref({})
// 组级 UI 状态（saving/checking/message）按组名存响应式 record——computed 每次重算产生新对象，
// 直接写在派生 group 上不持久（T05 实测：保存/Comprobar 的提示永不显示）。
const groupUi = reactive({})
function groupMessage(name) { return groupUi[name] || {} }

const PROVIDER_META = {
  'psp.dlocal': ['Cobros con dLocal', 'Cuenta para recibir pagos de usuarios.'],
  'psp.generic': ['Cobros con tu PSP', 'Canal propio o proveedor D0.'],
  'payout.generic': ['Pagos a usuarios', 'Cuenta para retiros SPEI.'],
  'tpl.skydropx': ['Envíos con Skydropx', 'Guía y seguimiento de paquetes.'],
  'tpl.estafeta': ['Envíos con Estafeta', 'Guía y seguimiento de paquetes.'],
}
const CHANNEL_META = { sms: ['SMS', 'Código de acceso por teléfono.'], push: ['Notificaciones', 'Avisos del navegador.'], fx: ['Tipo de cambio', 'Fuente para reportes y conversiones.'] }

const providerGroups = computed(() => {
  const groups = Object.entries(providerData.value).map(([name, data]) => makeGroup(name, data, PROVIDER_META[name]))
  const channels = Object.entries(channelData.value).map(([name, data]) => makeGroup(name, flattenChannel(data), CHANNEL_META[name], true))
  return [...groups, ...channels]
})

function flattenChannel(data) {
  const all = []
  for (const g of Object.values(data?.groups || {})) all.push(...(g.keys || []))
  return { label: data?.provider || data?.channel, active: data?.mode !== 'unconfigured', missing: data?.missing || [], keys: all }
}
function makeGroup(name, data, meta, channel = false) {
  const keys = (data?.keys || []).filter((f) => !['PSP_MX', 'PSP_CO', 'PSP_CL', 'PSP_PE', 'PAYOUT_MODE', 'TPL_MODE'].includes(f.key))
  const missing = data?.missing || []
  const fields = keys.map((f) => ({ ...f, input: '' }))
  return { name, channel, title: meta?.[0] || data?.label || name, help: meta?.[1] || 'Configuración protegida.', fields, status: missing.length ? 'pending' : (data?.active === false ? 'pending' : 'ready'), saving: false, checking: false, message: '', messageType: 'info' }
}
function isSecret(field) { return field.sensitivity === 'secret' || field.sensitivity === 'internal' }
function friendly(key, fallback) { const map = { DLOCAL_LOGIN: 'Identificador de cuenta', DLOCAL_TRANS_KEY: 'Clave de transacción', DLOCAL_SECRET: 'Secreto de firma', GENERIC_PSP_BASE_URL: 'Dirección del PSP', GENERIC_PSP_API_KEY: 'API key', GENERIC_PSP_SECRET: 'Secreto del PSP', GENERIC_PAYOUT_BASE_URL: 'Dirección de pagos', GENERIC_PAYOUT_API_KEY: 'API key de pagos', GENERIC_PAYOUT_SECRET: 'Secreto de pagos', SKYDROPX_CLIENT_ID: 'Client ID', SKYDROPX_CLIENT_SECRET: 'Client secret', SKYDROPX_API_KEY: 'API key', ESTAFETA_KEY: 'API key', SMS_TWILIO_ACCOUNT_SID: 'Account SID', SMS_TWILIO_AUTH_TOKEN: 'Auth token', SMS_TWILIO_FROM: 'Número de origen', SMS_ALIYUN_ACCESS_KEY_ID: 'Access Key ID', SMS_ALIYUN_ACCESS_KEY_SECRET: 'Access Key Secret', SMS_ALIYUN_SIGN_NAME: 'Nombre de firma', SMS_ALIYUN_TEMPLATE_CODE: 'Plantilla', VAPID_PUBLIC_KEY: 'Clave pública', VAPID_PRIVATE_KEY: 'Clave privada', VAPID_SUBJECT: 'Correo de contacto', FX_URL: 'Fuente de tipo de cambio' }; return map[key] || fallback || key }
function groupType(state) { return state === 'ready' ? 'success' : 'warning' }
function groupLabel(state) { return state === 'ready' ? 'Configurado' : 'Pendiente' }
function groupUiOf(name) {
  if (!groupUi[name]) groupUi[name] = { saving: false, checking: false, message: '', messageType: 'info' }
  return groupUi[name]
}
function message(group, text, type = 'success') { const ui = groupUiOf(group.name); ui.message = text; ui.messageType = type }

async function load() {
  loading.value = true
  try { const p = await api.get('/config/center/providers'); providerData.value = p.data.groups || {} } catch { /* interceptor */ }
  try { const c = await api.get('/config/center/channels'); channelData.value = c.data.channels || {} } catch { /* interceptor */ }
  loading.value = false
}
async function saveGroup(group) {
  if (!confirmPassword.value) { ElMessage.warning('Escribe tu contraseña de administrador antes de guardar'); return }
  const values = Object.fromEntries(group.fields.filter((f) => f.input.trim()).map((f) => [f.key, f.input]))
  if (!Object.keys(values).length) { ElMessage.info('No hay cambios para guardar'); return }
  groupUiOf(group.name).saving = true
  try {
    const url = group.channel ? '/config/center/channels/save' : '/config/center/providers/save'
    const body = group.channel ? { channel: group.name, values, confirm_password: confirmPassword.value } : { group: group.name, values, confirm_password: confirmPassword.value }
    await api.post(url, body); group.fields.forEach((f) => { f.input = '' }); message(group, 'Guardado de forma segura'); await load()
  } catch { message(group, 'No se pudo guardar. Revisa la contraseña y el formato.', 'error') }
  groupUiOf(group.name).saving = false
}
async function dryRun(group) {
  groupUiOf(group.name).checking = true
  try { const url = group.channel ? '/config/center/channels/dry-run' : '/config/center/providers/dry-run'; const body = group.channel ? { channel: group.name } : { group: group.name }; const r = await api.post(url, body); message(group, r.data?.ok ? 'Comprobación local correcta' : 'Faltan datos o hay un formato incorrecto', r.data?.ok ? 'success' : 'warning') } catch { message(group, 'No se pudo comprobar ahora', 'error') }
  groupUiOf(group.name).checking = false
}
async function revoke(key) {
  if (!confirmPassword.value) { ElMessage.warning('Escribe tu contraseña de administrador antes de retirar una credencial'); return }
  await ElMessageBox.confirm('La credencial dejará de usarse inmediatamente. Podrás volver a guardarla después.', 'Retirar credencial', { type: 'warning' })
  await api.post('/config/center/secret/revoke', { key, confirm_password: confirmPassword.value }); ElMessage.success('Credencial retirada'); await load()
}
onMounted(load)
</script>

<style scoped>
.credential-page { padding: 24px; max-width: 1400px; margin: 0 auto; }
.hero { display:flex; justify-content:space-between; gap:24px; margin-bottom:18px; }
.eyebrow { color:#8a5a19; font-size:12px; font-weight:700; letter-spacing:.12em; margin:0 0 8px; }
h1 { margin:0; color:#243042; font-size:30px; }.intro { max-width:780px; color:#687386; line-height:1.6; }
.notice { margin-bottom:16px; }.auth-card { margin-bottom:16px; }.group-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:16px; }
.card-header { display:flex; justify-content:space-between; gap:12px; }.card-header p { margin:5px 0 0; color:#7b8493; font-size:12px; }
.field-row { display:grid; grid-template-columns:180px minmax(0,1fr) auto; gap:8px; align-items:center; margin:12px 0; }.field-copy strong,.field-copy small { display:block; }.field-copy small { margin-top:3px; color:#8a94a3; font-size:11px; }
.card-actions { display:flex; gap:8px; margin-top:16px; }.group-message { margin-top:12px; }
@media(max-width:1000px){.group-grid{grid-template-columns:1fr}.field-row{grid-template-columns:150px minmax(0,1fr) auto}}@media(max-width:640px){.credential-page{padding:16px}.hero{display:block}.field-row{grid-template-columns:1fr}.field-row .el-button{justify-self:start}}
</style>
