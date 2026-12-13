<template>
  <section class="credential-page" v-loading="loading">
    <div class="hero">
      <div>
        <p class="eyebrow">引导式配置</p>
        <h1>真实凭证中心</h1>
        <p class="intro">管理短信、物流和出金通道。凭证加密保存，启用后新请求立即使用所选服务。</p>
      </div>
      <el-tag type="warning" effect="dark" size="large">受保护操作</el-tag>
    </div>

    <el-alert class="notice" type="info" :closable="false" show-icon>
      模拟模式会在登录页显示验证码、生成模拟运单和出金流水。保存凭证不会自动切换模式，已启用通道的凭证更新后立即生效。检查格式不会调用供应商。
    </el-alert>

    <el-alert v-if="preview" class="notice" type="warning" :closable="false" title="当前是隔离预览环境，仅支持模拟。请在正式服务中配置真实凭证。" />
    <el-alert v-if="!canSave" class="notice" type="error" :closable="false" title="服务器尚未配置有效的凭证加密密钥，暂时无法保存。" />
    <div class="modes">
      <div v-for="item in modes" :key="item.title"><span>{{ item.title }}</span><b>{{ item.mode }}</b></div>
    </div>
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
          <div class="card-header"><div><b>{{ group.title }}</b><p>{{ group.help }}</p></div><el-tag :type="group.status === 'ready' ? 'success' : 'info'">{{ group.control?.active ? (group.control.ok ? '已启用' : '配置异常') : group.status === 'ready' ? '已配置' : '待配置' }}</el-tag></div>
        </template>
        <div v-for="field in group.fields" :key="field.key" class="field-row">
          <div class="field-copy"><strong>{{ friendly(field.key, field.label) }}</strong><small>{{ field.present ? ('已配置 · ' + (field.masked || '已隐藏')) : '尚未配置' }}</small></div>
          <el-select v-if="field.key === 'TPL_CARRIER'" v-model="draft[field.key]" placeholder="默认 Estafeta">
            <el-option v-for="c in ['estafeta','dhl','fedex']" :key="c" :value="c" :label="c.toUpperCase()" />
          </el-select>
          <el-input v-else v-model="draft[field.key]" :type="isSecret(field) ? 'password' : 'text'" :show-password="isSecret(field)" :placeholder="field.present ? '填写新值以替换' : '在这里粘贴'" />
          <el-button v-if="field.source === 'vault'" text type="danger" @click="revoke(field.key)">撤销</el-button>
        </div>
        <div v-if="group.control?.errors.length" class="missing">启用前需检查 {{ group.control.errors.map(k => friendly(k)).join('、') }}</div>
        <div class="card-actions"><el-button type="primary" :disabled="!canSave" :loading="groupMessage(group.name)?.saving" @click="saveGroup(group)">保存修改</el-button><el-button :loading="groupMessage(group.name)?.checking" @click="dryRun(group)">检查格式</el-button>
          <el-button v-if="group.control && !group.control.active" :disabled="preview || !canSave || !group.control.ok || dirty(group)" type="warning" @click="switchMode(group, false)">启用真实通道</el-button>
          <el-button v-if="group.control?.active && !production" :disabled="!canSave" @click="switchMode(group, true)">切回模拟</el-button>
        </div>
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
const draft = reactive({})
const preview = ref(false)
const production = ref(false)
const canSave = ref(true)
const modes = computed(() => [
  { title: '短信', mode: channelData.value.sms?.provider },
  { title: '物流', mode: providerData.value['tpl.skydropx']?.control?.current },
  { title: '出金', mode: providerData.value['payout.generic']?.control?.current },
].map(item => ({ ...item, mode: ({ mock: '模拟', real: '通用 SPEI', aliyun: '阿里云国际', twilio: 'Twilio', skydropx: 'Skydropx', estafeta: 'Estafeta' })[item.mode] || '暂不可用' })))
// 组级 UI 状态（saving/checking/message）按组名存响应式 record——computed 每次重算产生新对象，
// 直接写在派生 group 上不持久（T05 实测：保存/检查格式 的提示永不显示）。
const groupUi = reactive({})
function groupMessage(name) { return groupUi[name] || {} }

const PROVIDER_META = {
  'psp.dlocal': ['dLocal 收款', '接收用户付款的用户账户。'],
  'psp.generic': ['你的 PSP 收款', '自建渠道或 D0 服务商。'],
  'payout.generic': ['通用 SPEI 出金', '服务地址不含 /payouts。回调须包含币种、金额、流水号和签名。'],
  'tpl.skydropx': ['Skydropx 发货', '官方接口使用 OAuth，地址留空即可。旧版网关才需要 API Key。'],
  'tpl.estafeta': ['Estafeta 发货', '填写兼容 /labels 和 /tracking 的网关地址与密钥。'],
}
const CHANNEL_META = { 'sms.twilio': ['Twilio 短信', '使用已开通墨西哥短信权限的发送号码。'], 'sms.aliyun': ['阿里云国际短信', '使用国际站的短信发送方标识。'], push: ['推送通知', '浏览器通知凭证。'], fx: ['汇率', '报表与换汇的数据源。'] }

const providerGroups = computed(() => {
  const groups = Object.entries(providerData.value).map(([name, data]) => makeGroup(name, data, PROVIDER_META[name]))
  const { sms, ...other } = channelData.value
  const messages = Object.entries(sms?.groups || {}).map(([name, data]) => makeGroup(name, data, CHANNEL_META[name], true))
  const channels = Object.entries(other).map(([name, data]) => makeGroup(name, flattenChannel(data), CHANNEL_META[name], true))
  return [...messages, ...groups.filter(g => g.control), ...groups.filter(g => !g.control), ...channels]
})

function flattenChannel(data) {
  const all = []
  for (const g of Object.values(data?.groups || {})) all.push(...(g.keys || []))
  return { label: data?.provider || data?.channel, active: data?.mode !== 'unconfigured', missing: data?.missing || [], keys: all }
}
function makeGroup(name, data, meta, channel = false) {
  const fields = data?.keys || []
  const ready = data.control ? data.control.ok : data.active && !data.missing?.length
  return { name, channel, control: data.control, title: meta?.[0] || data.label, help: meta?.[1], fields, status: ready ? 'ready' : 'pending' }
}
function isSecret(field) { return field.sensitivity === 'secret' || field.sensitivity === 'internal' }
function friendly(key, fallback) { const map = { TPL_CARRIER: '承运商', SKYDROPX_URL: '接口地址（可选）', ESTAFETA_URL: '网关地址', SHIP_FROM_NAME: '寄件人姓名', SHIP_FROM_PHONE: '寄件电话', SHIP_FROM_STREET: '街道和门牌号', SHIP_FROM_DISTRICT: '街区', SHIP_FROM_STATE: '州', SHIP_FROM_CITY: '城市', SHIP_FROM_ZIP: '寄件邮编', SHIP_FROM_EMAIL: '运单联系邮箱', SHIP_FROM_REFERENCE: '寄件地址参照物', SHIP_FROM_COMPANY: '寄件公司', SHIP_PACKAGE_TYPE: '包装代码', SHIP_CONSIGNMENT_NOTE: '货物分类代码', TPL_CALLBACK_SECRET: '物流回调密钥（可选）', DLOCAL_LOGIN: '账户标识', DLOCAL_TRANS_KEY: '交易密钥', DLOCAL_SECRET: '签名密钥', GENERIC_PSP_BASE_URL: 'PSP 地址', GENERIC_PSP_API_KEY: 'API key', GENERIC_PSP_SECRET: 'PSP 密钥', GENERIC_PAYOUT_BASE_URL: '出金地址', GENERIC_PAYOUT_API_KEY: '出金 API key', GENERIC_PAYOUT_SECRET: '出金密钥', SKYDROPX_CLIENT_ID: 'Client ID', SKYDROPX_CLIENT_SECRET: 'Client secret', SKYDROPX_API_KEY: 'API key', ESTAFETA_KEY: 'API key', SMS_TWILIO_ACCOUNT_SID: 'Account SID', SMS_TWILIO_AUTH_TOKEN: 'Auth token', SMS_TWILIO_FROM: '发送号码', SMS_ALIYUN_ACCESS_KEY_ID: 'Access Key ID', SMS_ALIYUN_ACCESS_KEY_SECRET: 'Access Key Secret', SMS_ALIYUN_SIGN_NAME: '发送方标识', VAPID_PUBLIC_KEY: '公钥', VAPID_PRIVATE_KEY: '私钥', VAPID_SUBJECT: '联系邮箱', FX_URL: '汇率来源' }; return map[key] || fallback || key }
function dirty(group) { return group.fields.some(f => draft[f.key]?.trim()) }
async function switchMode(group, mock) {
  if (!confirmPassword.value) return ElMessage.warning('请先输入管理员密码')
  const action = mock ? '切回模拟' : '启用' + group.title
  try {
    await ElMessageBox.confirm(mock ? '后续请求将使用模拟通道，不会调用供应商。' : '后续业务请求会调用供应商，可能产生费用或真实转账。请先确认已完成供应商联调。', action, { type: 'warning', confirmButtonText: action })
  } catch { return }
  try {
    await api.post('/config/center/mode', { group: group.name, mock, confirm_password: confirmPassword.value })
    confirmPassword.value = ''
    await load()
    message(group, '已' + action)
  } catch (err) { message(group, err.message, 'error') }
}
function groupUiOf(name) {
  if (!groupUi[name]) groupUi[name] = { saving: false, checking: false, message: '', messageType: 'info' }
  return groupUi[name]
}
function message(group, text, type = 'success') { const ui = groupUiOf(group.name); ui.message = text; ui.messageType = type }

async function load() {
  loading.value = true
  try { const p = await api.get('/config/center/providers'); providerData.value = p.data.groups || {} } catch { /* interceptor */ }
  try { const c = await api.get('/config/center/channels'); channelData.value = c.data.channels || {}; preview.value = c.data.preview; production.value = c.data.production; canSave.value = c.data.canSave } catch { /* interceptor */ }
  loading.value = false
}
async function saveGroup(group) {
  if (!confirmPassword.value) { ElMessage.warning('保存前请输入管理员密码'); return }
  const values = Object.fromEntries(group.fields.filter(f => draft[f.key]?.trim()).map(f => [f.key, draft[f.key].trim()]))
  if (!Object.keys(values).length) { ElMessage.info('没有需要保存的修改'); return }
  groupUiOf(group.name).saving = true
  try {
    const url = group.channel ? '/config/center/channels/save' : '/config/center/providers/save'
    const body = group.channel ? { channel: group.name.split('.')[0], values, confirm_password: confirmPassword.value } : { group: group.name, values, confirm_password: confirmPassword.value }
    const result = await api.post(url, body)
    for (const field of result.data.saved) delete draft[field.key]
    if (result.data.rejected?.length) message(group, '未保存 ' + result.data.rejected.join('、'), 'warning')
    else message(group, '凭证已保存，当前模式未改变')
    await load()
  } catch (err) { message(group, err.businessCode ? err.message : '保存失败，请检查密码和格式', 'error') }
  groupUiOf(group.name).saving = false
}
async function dryRun(group) {
  if (dirty(group)) return message(group, '请先保存修改', 'warning')
  if (group.control) {
    await load()
    const check = providerGroups.value.find(g => g.name === group.name)?.control
    return message(group, check?.ok ? '已保存的格式通过检查，尚未验证供应商连接' : '请补齐或更正上方标注的配置', check?.ok ? 'success' : 'warning')
  }
  groupUiOf(group.name).checking = true
  try { const url = group.channel ? '/config/center/channels/dry-run' : '/config/center/providers/dry-run'; const body = group.channel ? { channel: group.name } : { group: group.name }; const r = await api.post(url, body); message(group, r.data?.ok ? '本地校验通过' : '数据缺失或格式不正确', r.data?.ok ? 'success' : 'warning') } catch { message(group, '暂无法校验', 'error') }
  groupUiOf(group.name).checking = false
}
async function revoke(key) {
  if (!confirmPassword.value) { ElMessage.warning('撤销前请输入管理员密码'); return }
  await ElMessageBox.confirm('撤销后该凭证立即停用，之后可重新保存。', '撤销 凭证', { type: 'warning' })
  await api.post('/config/center/secret/revoke', { key, confirm_password: confirmPassword.value }); ElMessage.success('凭证已撤销'); await load()
}
onMounted(load)
</script>

<style scoped>
.credential-page { padding: 24px; max-width: 1400px; margin: 0 auto; }
.hero { display:flex; justify-content:space-between; gap:24px; margin-bottom:18px; }
.eyebrow { color:#8a5a19; font-size:12px; font-weight:700; letter-spacing:.12em; margin:0 0 8px; }
h1 { margin:0; color:#243042; font-size:30px; }.intro { max-width:780px; color:#5d6879; line-height:1.6; }
.notice { margin-bottom:16px; }.auth-card { margin-bottom:16px; }.group-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:16px; }
.card-header { display:flex; justify-content:space-between; gap:12px; }.card-header p { margin:5px 0 0; color:#5f6877; font-size:12px; }
.field-row { display:grid; grid-template-columns:180px minmax(0,1fr) auto; gap:8px; align-items:center; margin:12px 0; }.field-copy strong,.field-copy small { display:block; }.field-copy small { margin-top:3px; color:#5f6877; font-size:12px; }
.modes { display:grid; grid-template-columns:repeat(3,1fr); gap:12px; margin-bottom:16px; }
.modes div { padding:14px; background:var(--el-fill-color-light); border-radius:8px; }
.modes span { display:block; color:var(--el-text-color-secondary); font-size:13px; margin-bottom:6px; }
.missing { font-size:13px; color:var(--el-text-color-regular); line-height:1.7; }
.field-copy { overflow-wrap:anywhere; }
.card-actions .el-button { margin-left:0; }
.card-actions { display:flex; flex-wrap:wrap; gap:8px; margin-top:16px; }.group-message { margin-top:12px; }
@media(max-width:1000px){.group-grid{grid-template-columns:1fr}.field-row{grid-template-columns:150px minmax(0,1fr) auto}}@media(max-width:640px){.credential-page{padding:16px}.hero{display:block}.field-row{grid-template-columns:1fr}.field-row .el-button{justify-self:start}}
</style>
