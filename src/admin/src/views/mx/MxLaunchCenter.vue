<template>
  <section class="launch-page" v-loading="loading">
    <div class="hero">
      <div>
        <p class="eyebrow">日常运营</p>
        <h1>上线运营中心</h1>
        <p class="intro">这里会告诉你还缺什么，以及下一步怎么做。复杂技术设置已放在高级设置中。</p>
      </div>
      <el-tag v-if="dash" :type="overallType" effect="dark" size="large">{{ overallLabel }}</el-tag>
    </div>

    <el-alert v-if="nextTask" class="next-alert" type="warning" :closable="false" show-icon>
      <template #title>下一步</template>
      <span>{{ nextTask.title }} · {{ nextTask.action }}</span>
      <el-button link type="primary" @click="go(nextTask.path)">打开任务</el-button>
    </el-alert>

    <div class="task-grid">
      <el-card v-for="task in tasks" :key="task.id" class="task-card" shadow="hover">
        <div class="task-top">
          <div class="task-icon"><el-icon :size="22"><component :is="task.icon" /></el-icon></div>
          <el-tag :type="taskType(task)" size="small">{{ taskLabel(task) }}</el-tag>
        </div>
        <h2>{{ task.title }}</h2>
        <p>{{ task.description }}</p>
        <div class="task-detail">{{ task.action }}</div>
        <el-button type="primary" plain @click="go(task.path)">{{ task.button }}</el-button>
      </el-card>
    </div>

    <el-card class="summary-card">
      <template #header><b>快速概览</b></template>
      <div class="summary-grid">
        <div><span>已完成检查</span><strong>{{ readyChecks }}/{{ totalChecks }}</strong></div>
        <div><span>待完成外部步骤</span><strong>{{ pendingGates }}</strong></div>
        <div><span>基础设施</span><strong>{{ infraLabel }}</strong></div>
        <div><span>真实操作</span><strong>始终需要授权</strong></div>
      </div>
    </el-card>
  </section>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { CreditCard, Van, ChatDotRound, Lock, DocumentChecked, Promotion } from '@element-plus/icons-vue'
import api from '../../utils/api'

const router = useRouter()
const loading = ref(false)
const dash = ref(null)
const infra = ref({ kms: null, agent: null, backup: null })

const tasks = computed(() => [
  { id: 'payments', title: '收款', description: '配置收款账户，并检查是否可以接收订单。', action: gateAction('G1'), button: '管理真实凭证', path: '/mx/credentials', icon: CreditCard, state: gateState('G1') },
  { id: 'shipping', title: '发货', description: '连接物流账户，并检查测试面单流程。', action: gateAction('G2'), button: '管理真实凭证', path: '/mx/credentials', icon: Van, state: gateState('G2') },
  { id: 'messages', title: '短信、推送和营销', description: '配置短信、浏览器通知和营销回传账户。', action: gateAction('G3', 'G4', 'G5'), button: '管理真实凭证', path: '/mx/credentials', icon: ChatDotRound, state: groupState(['G3', 'G4', 'G5']) },
  { id: 'domain', title: '域名与安全', description: '检查域名、证书、密钥和备份。', action: domainAction(), button: '检查安全设置', path: '/mx/ops_center', icon: Lock, state: infraState.value },
  { id: 'compliance', title: '法务与出金', description: '上传法务资料，完成 AML 和出金准备。', action: gateAction('G7', 'G9'), button: '检查合规资料', path: '/mx/config_center', icon: DocumentChecked, state: groupState(['G7', 'G9']) },
  { id: 'publish', title: '发布上线', description: '所有检查和授权通过后，才可以申请开流量。', action: publishAction(), button: '查看上线检查', path: '/mx/config_center', icon: Promotion, state: publishState.value },
])

const gateRows = computed(() => dash.value?.gates || [])
const checks = computed(() => dash.value?.checks || [])
const totalChecks = computed(() => checks.value.length || 0)
const readyChecks = computed(() => checks.value.filter((x) => x.status === 'ok').length)
const pendingGates = computed(() => gateRows.value.filter((x) => x.state !== 'AUTHORIZED').length)
const overallType = computed(() => dash.value?.summary === 'ok' ? 'success' : 'warning')
const overallLabel = computed(() => dash.value?.summary === 'ok' ? '可以检查' : '还有未完成步骤')
const infraState = computed(() => {
  const kmsOk = infra.value.kms?.healthy === true
  const agentOk = infra.value.agent?.configured === true
  const backupOk = infra.value.backup?.enabled === true
  return kmsOk && agentOk && backupOk ? 'ready' : 'pending'
})
const infraLabel = computed(() => infraState.value === 'ready' ? '已完成' : '待处理')
const publishState = computed(() => dash.value?.summary === 'ok' && pendingGates.value === 0 ? 'ready' : 'pending')
const nextTask = computed(() => tasks.value.find((task) => task.state !== 'ready'))

function gateState(id) { return gateRows.value.find((x) => x.id === id)?.state === 'AUTHORIZED' ? 'ready' : (gateRows.value.find((x) => x.id === id)?.state === 'READY' ? 'review' : 'pending') }
function groupState(ids) { return ids.every((id) => gateState(id) === 'ready') ? 'ready' : (ids.some((id) => gateState(id) === 'review') ? 'review' : 'pending') }
function taskLabel(task) { return task.state === 'ready' ? '已就绪' : (task.state === 'review' ? '需要检查' : '待处理') }
function taskType(task) { return task.state === 'ready' ? 'success' : (task.state === 'review' ? 'warning' : 'info') }
function gateAction(...ids) {
  const pending = ids.filter((id) => gateState(id) !== 'ready')
  return pending.length ? `还缺少 ${pending.join(', ')}` : '已检查'
}
function domainAction() { return infraState.value === 'ready' ? '已检查' : '还缺少域名、密钥、部署代理或备份' }
function publishAction() { return publishState.value === 'ready' ? '可以申请审批' : '当前还不能发布' }
function go(path) { router.push(path) }

async function load() {
  loading.value = true
  try { const r = await api.get('/config/center/readiness'); dash.value = r.data } catch { /* interceptor */ }
  try { const [kms, agent, backup] = await Promise.all([api.get('/infra/kms'), api.get('/infra/agent'), api.get('/infra/backup')]); infra.value = { kms: kms.data, agent: agent.data, backup: backup.data } } catch { /* interceptor */ }
  loading.value = false
}
onMounted(load)
</script>

<style scoped>
.launch-page { padding: 24px; max-width: 1360px; margin: 0 auto; }
.hero { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; margin-bottom: 22px; }
.eyebrow { margin: 0 0 8px; color: #8a5a19; font-size: 12px; font-weight: 700; letter-spacing: .12em; }
h1 { margin: 0; color: #243042; font-size: clamp(22px, 3vw, 30px); }
.intro { max-width: 720px; margin: 10px 0 0; color: #5d6879; line-height: 1.6; }
.next-alert { margin-bottom: 18px; }
.next-alert .el-button { margin-left: 12px; }
.task-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
.task-card { display: flex; flex-direction: column; }
.task-card :deep(.el-card__body) { flex: 1; display: flex; flex-direction: column; align-items: flex-start; }
.task-card .el-button { margin-top: auto; }
.task-top { width: 100%; display: flex; align-items: center; justify-content: space-between; }
.task-icon { display: grid; place-items: center; width: 42px; height: 42px; border-radius: 12px; color: #8a5a19; background: #fff1d8; }
.task-card h2 { margin: 16px 0 8px; font-size: 19px; color: #243042; }
.task-card p { margin: 0 0 12px; color: #5d6879; line-height: 1.5; }
.task-detail { min-height: 22px; margin-bottom: 14px; color: #8a5a19; font-size: 13px; font-weight: 600; }
.summary-card { margin-top: 18px; }
.summary-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
.summary-grid div { overflow-wrap: anywhere; padding: 12px; border-radius: 10px; background: #f7f8fa; }
.summary-grid span, .summary-grid strong { display: block; }
.summary-grid span { color: #606266; font-size: 12px; }
.summary-grid strong { margin-top: 6px; color: #243042; font-size: 16px; }
@media (max-width: 1000px) { .task-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } .summary-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 640px) { .launch-page { padding: 16px; } .hero { display: block; } .hero .el-tag { margin-top: 14px; } .task-grid { grid-template-columns: 1fr; } }
</style>
