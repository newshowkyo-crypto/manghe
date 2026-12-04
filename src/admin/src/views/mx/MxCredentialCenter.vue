<template>
  <section class="credential-page" v-loading="loading">
    <div class="hero">
      <div>
        <p class="eyebrow">引导式配置</p>
        <h1>真实凭证中心</h1>
        <p class="intro">Aquí se guardan las cuentas reales de cobros, envíos, SMS, notificaciones y tipo de cambio. Los secretos se cifran automáticamente. Esta pantalla nunca vuelve a mostrar un secreto guardado.</p>
      </div>
      <el-tag type="warning" effect="dark" size="large">受保护操作</el-tag>
    </div>

    <el-alert class="notice" type="info" :closable="false" show-icon>
      Para guardar o retirar una credencial necesitas volver a confirmar tu contraseña de administrador. Después de guardar, usa “检查格式” para revisar el formato. La comprobación no hace llamadas reales.
    </el-alert>

    <el-card class="auth-card">
      <el-form inline>
        <el-form-item label="管理员密码">
          <el-input v-model="confirmPassword" type="password" show-password placeholder="保存时需要" style="width:260px" />
        </el-form-item>
        <el-button text @click="confirmPassword = ''">清空</el-button>
      </el-form>
    </el-card>

    <div class="group-grid">
      <el-card v-for="group in providerGroups" :key="group.name" class="credential-card">
        <template #header>
          <div class="card-header"><div><b>{{ group.title }}</b><p>{{ group.help }}</p></div><el-tag :type="groupType(group.status)">{{ groupLabel(group.status) }}</el-tag></div>
        </template>
        <div v-for="field in group.fields" :key="field.key" class="field-row">
          <div class="field-copy"><strong>{{ friendly(field.key, field.label) }}</strong><small>{{ field.present ? ('Guardado · ' + (field.masked || 'oculto')) : '尚未配置' }}</small></div>
          <el-input v-model="field.input" :type="isSecret(field) ? 'password' : 'text'" :show-password="isSecret(field)" :placeholder="field.present ? '填写新值以替换' : '在这里粘贴'" />
          <el-button v-if="field.present" text type="danger" @click="revoke(field.key)">撤销</el-button>
        </div>
        <div class="card-actions"><el-button type="primary" :loading="groupMessage(group.name)?.saving" @click="saveGroup(group)">保存修改</el-button><el-button :loading="groupMessage(group.name)?.checking" @click="dryRun(group)">检查格式</el-button></div>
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
// 直接写在派生 group 上不持久（T05 实测：保存/检查格式 的提示永不显示）。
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
  const keys = (data?.keys || []).filter((f) => !['PSP_MX', 'PSP_CO', 'PSP_CL', 'PSP_PE', '出金模式', '物流模式'].includes(f.key))
  const missing = data?.missing || []
  const fields = keys.map((f) => ({ ...f, input: '' }))
  return { name, channel, title: meta?.[0] || data?.label || name, help: meta?.[1] || 'Configuración protegida.', fields, status: missing.length ? 'pending' : (data?.active === false ? 'pending' : 'ready'), saving: false, checking: false, message: '', messageType: 'info' }
}
function isSecret(field) { return field.sensitivity === 'secret' || field.sensitivity === 'internal' }
function friendly(key, fallback) { const map = { DLOCAL_LOGIN: '账户标识', DLOCAL_TRANS_KEY: '交易密钥', DLOCAL_SECRET: '签名密钥', GENERIC_PSP_BASE_URL: 'PSP 地址', GENERIC_PSP_API_KEY: 'API key', GENERIC_PSP_SECRET: 'Secreto del PSP', GENERIC_PAYOUT_BASE_URL: '出金地址', GENERIC_PAYOUT_API_KEY: 'API key de pagos', GENERIC_PAYOUT_SECRET: 'Secreto de pagos', SKYDROPX_CLIENT_ID: 'Client ID', SKYDROPX_CLIENT_SECRET: 'Client secret', SKYDROPX_API_KEY: 'API key', ESTAFETA_KEY: 'API key', SMS_TWILIO_ACCOUNT_SID: 'Account SID', SMS_TWILIO_AUTH_TOKEN: 'Auth token', SMS_TWILIO_FROM: '发送号码', SMS_ALIYUN_ACCESS_KEY_ID: 'Access Key ID', SMS_ALIYUN_ACCESS_KEY_SECRET: 'Access Key Secret', SMS_ALIYUN_SIGN_NAME: 'Nombre de firma', SMS_ALIYUN_TEMPLATE_CODE: 'Plantilla', VAPID_PUBLIC_KEY: '公钥', VAPID_PRIVATE_KEY: '私钥', VAPID_SUBJECT: '联系邮箱', FX_URL: '汇率来源' }; return map[key] || fallback || key }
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
  if (!confirmPassword.value) { ElMessage.warning('保存前请输入管理员密码'); return }
  const values = Object.fromEntries(group.fields.filter((f) => f.input.trim()).map((f) => [f.key, f.input]))
  if (!Object.keys(values).length) { ElMessage.info('没有需要保存的修改'); return }
  groupUiOf(group.name).saving = true
  try {
    const url = group.channel ? '/config/center/channels/save' : '/config/center/providers/save'
    const body = group.channel ? { channel: group.name, values, confirm_password: confirmPassword.value } : { group: group.name, values, confirm_password: confirmPassword.value }
    await api.post(url, body); group.fields.forEach((f) => { f.input = '' }); message(group, '已安全保存'); await load()
  } catch { message(group, '保存失败，请检查密码和格式', 'error') }
  groupUiOf(group.name).saving = false
}
async function dryRun(group) {
  groupUiOf(group.name).checking = true
  try { const url = group.channel ? '/config/center/channels/dry-run' : '/config/center/providers/dry-run'; const body = group.channel ? { channel: group.name } : { group: group.name }; const r = await api.post(url, body); message(group, r.data?.ok ? 'Comprobación local correcta' : '数据缺失或格式不正确', r.data?.ok ? 'success' : 'warning') } catch { message(group, 'No se pudo comprobar ahora', 'error') }
  groupUiOf(group.name).checking = false
}
async function revoke(key) {
  if (!confirmPassword.value) { ElMessage.warning('撤销前请输入管理员密码'); return }
  await ElMessageBox.confirm('La credencial dejará de usarse inmediatamente. Podrás volver a guardarla después.', '撤销 credencial', { type: 'warning' })
  await api.post('/config/center/secret/revoke', { key, confirm_password: confirmPassword.value }); ElMessage.success('凭证已撤销'); await load()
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
