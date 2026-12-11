<template><section class="mxpage">
  <h2>上线配置中心</h2>

  <el-card class="block" v-loading="loading">
    <template #header><b>就绪度概览</b> （与 CLI 同一数据源）</template>
    <el-tag v-if="dash" :type="dash.summary === 'ok' ? 'success' : 'danger'">{{ SUMMARY_LABEL[dash.summary] || dash.summary }}</el-tag>
    <el-table v-if="dash" :data="dash.checks" size="small" style="margin-top:12px">
      <el-table-column prop="id" label="检查项" width="140" />
      <el-table-column prop="status" label="状态" width="110">
        <template #default="{ row }">
          <el-tag :type="row.status === 'ok' ? 'success' : (row.status === 'gate' ? 'warning' : 'danger')" size="small">{{ CHECK_LABEL[row.status] || row.status }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="reason_count" label="明细" />
    </el-table>
    <el-table v-if="dash" :data="dash.gates" size="small" style="margin-top:12px">
      <el-table-column prop="id" label="闸门" width="90" />
      <el-table-column prop="state" label="状态" width="140">
        <template #default="{ row }">
          <el-tag :type="row.state === 'AUTHORIZED' ? 'success' : (row.state === 'READY' ? 'warning' : 'info')" size="small">{{ GATE_LABEL[row.state] || row.state }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="blocked" label="阻断数" width="110" />
    </el-table>
  </el-card>

  <el-card class="block">
    <template #header><b>配置盘点</b>（每个配置项的状态与可见性）</template>
    <el-table :data="inventory" size="small" :default-sort="{ prop: 'domain' }">
      <el-table-column prop="key" label="键" width="220" sortable />
      <el-table-column prop="domain" label="域" width="130" sortable />
      <el-table-column prop="state" label="状态" width="180">
        <template #default="{ row }">
          <el-tag :type="stateTag(row.state)" size="small">{{ STATE_LABEL[row.state] || row.state }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="visibility" label="可见性" width="120" />
      <el-table-column prop="restart_required" label="需重启" width="150">
        <template #default="{ row }">{{ row.restart_required ? '是' : '否' }}</template>
      </el-table-column>
    </el-table>
  </el-card>

  <el-card class="block">
    <template #header><b>渠道分组：按组显示状态</b></template>
    <div v-for="(g, name) in providers" :key="name" style="margin-bottom:10px">
      <b>{{ name }}</b>
      <el-tag :type="g.active ? 'success' : 'info'" size="small" style="margin:0 8px">{{ g.active ? '已启用' : '未启用' }}</el-tag>
      <el-tag v-if="g.mock" type="warning" size="small">模拟模式</el-tag>
      <span v-if="g.missing && g.missing.length" class="hint">缺失： {{ g.missing.join(', ') }}</span>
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

// 状态词与 API 返回值一一对应；词表之外的原样显示
const SUMMARY_LABEL = { ok: '就绪', fail: '未就绪' }
const CHECK_LABEL = { ok: '通过', gate: '受闸门限制', fail: '未通过' }
const GATE_LABEL = { AUTHORIZED: '已授权', READY: '已就绪，待授权', PENDING: '前置条件未齐' }
const STATE_LABEL = {
  verified: '已验证', configured: '已配置', pending_verification: '待验证',
  invalid_format: '格式错误', restart_required: '需重启', revoked: '已撤销', unconfigured: '未配置',
}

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
.hint { color: var(--el-text-color-secondary); font-size: 12px; margin-left: 8px; }
</style>
