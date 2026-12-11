<template><section class="mxpage">
  <h2>基础设施运维中心</h2>

  <el-card class="block" v-loading="loading">
    <template #header><b>KMS / 主密钥</b>（只显示状态与指纹，密钥本身不会显示）</template>
    <el-descriptions v-if="kms" :column="2" border size="small">
      <el-descriptions-item label="状态">
        <el-tag :type="kms.healthy ? 'success' : 'danger'" size="small">{{ kms.healthy ? '正常' : (kms.code || 'error') }}</el-tag>
      </el-descriptions-item>
      <el-descriptions-item label="密钥 ID">{{ kms.key_id || '—' }}</el-descriptions-item>
      <el-descriptions-item label="建议轮换">{{ kms.rotation_due === null ? '—' : (kms.rotation_due ? '是' : '否') }}</el-descriptions-item>
      <el-descriptions-item label="Vault 探针">{{ kms.vault_probe || '—' }}</el-descriptions-item>
    </el-descriptions>
  </el-card>

  <el-card class="block">
    <template #header><b>备份：配置与恢复</b>（须显式指定数据库路径；受保护的库会被拒绝）</template>
    <el-form inline label-width="150px">
      <el-form-item label="目录"><el-input v-model="bk.backup_path" style="width:280px" /></el-form-item>
      <el-form-item label="间隔（小时）"><el-input-number v-model="bk.interval_hours" :min="1" :step="1" /></el-form-item>
      <el-form-item label="保留（天）"><el-input-number v-model="bk.retention_days" :min="1" :step="1" /></el-form-item>
      <el-form-item><el-button type="primary" :loading="savingBk" @click="save备份">保存</el-button></el-form-item>
    </el-form>
  </el-card>

  <el-card class="block">
    <template #header><b>部署：计划与部署包</b>（没有部署代理时只停在「待执行」，不会显示成「已执行」）</template>
    <el-alert v-if="!deployAgentConfigured" type="warning" :closable="false" show-icon
      title="未配置部署代理：只生成部署包，不会自动执行" />
    <el-alert v-else type="success" :closable="false" show-icon title="部署代理已配置（仅服务端可见）" />
    <div class="hint">执行计划需要 HMAC 审批签名；执行与回滚遵循 q-deploy-agent 协议。</div>
  </el-card>

  <el-card class="block">
    <template #header><b>DNS / TLS</b> （探测与模板 — 实际变更由注册商/nginx 执行）</template>
    <el-form inline label-width="130px">
      <el-form-item label="域"><el-input v-model="dnsHost" style="width:220px" /></el-form-item>
      <el-form-item><el-button :loading="probing" @click="probeDns">DNS 探测</el-button></el-form-item>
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
const save备份 = async () => {
  savingBk.value = true
  try { await api.post('/infra/backup', bk.value) } catch (e) { /* interceptor */ }
  savingBk.value = false
}
const probeDns = async () => {
  probing.value = true
  try {
    const r = await api.post('/infra/dns-probe', { host: dnsHost.value })
    const d = r.data
    dnsResult.value = d.resolved ? ('已解析： ' + JSON.stringify(d.records)) : ('未解析 (' + (d.code || '?') + ') — sonda informativa, el cambio real es del registrador')
  } catch (e) { /* interceptor */ }
  probing.value = false
}
onMounted(load)
</script>
<style scoped>
.mxpage { padding: 16px; }
.block { margin-bottom: 16px; }
.hint { color: var(--el-text-color-secondary); font-size: 12px; }
</style>
