<template>
  <section class="launch-page" v-loading="loading">
    <div class="hero">
      <div>
        <p class="eyebrow">OPERACIÓN DIARIA</p>
        <h1>Panel de lanzamiento</h1>
        <p class="intro">Aquí ves qué falta para operar. Abre una tarea y sigue los pasos indicados. Las opciones técnicas están en Configuración avanzada.</p>
      </div>
      <el-tag v-if="dash" :type="overallType" effect="dark" size="large">{{ overallLabel }}</el-tag>
    </div>

    <el-alert v-if="nextTask" class="next-alert" type="warning" :closable="false" show-icon>
      <template #title>Siguiente paso</template>
      <span>{{ nextTask.title }} · {{ nextTask.action }}</span>
      <el-button link type="primary" @click="go(nextTask.path)">Abrir tarea</el-button>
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
      <template #header><b>Resumen rápido</b></template>
      <div class="summary-grid">
        <div><span>Comprobaciones listas</span><strong>{{ readyChecks }}/{{ totalChecks }}</strong></div>
        <div><span>Pasos externos pendientes</span><strong>{{ pendingGates }}</strong></div>
        <div><span>Infraestructura</span><strong>{{ infraLabel }}</strong></div>
        <div><span>Acción real</span><strong>Siempre requiere autorización</strong></div>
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
  { id: 'payments', title: 'Cobrar', description: 'Configura el proveedor de pagos y comprueba que puede recibir una orden.', action: gateAction('G1'), button: 'Configurar pagos', path: '/mx/config_center', icon: CreditCard, state: gateState('G1') },
  { id: 'shipping', title: 'Enviar premios', description: 'Conecta la paquetería y valida una guía de prueba.', action: gateAction('G2'), button: 'Configurar envíos', path: '/mx/config_center', icon: Van, state: gateState('G2') },
  { id: 'messages', title: 'Mensajes y marketing', description: 'Activa SMS, notificaciones y eventos de marketing cuando tengas sus cuentas.', action: gateAction('G3', 'G4', 'G5'), button: 'Configurar canales', path: '/mx/config_center', icon: ChatDotRound, state: groupState(['G3', 'G4', 'G5']) },
  { id: 'domain', title: 'Dominio y seguridad', description: 'Comprueba dominio, certificado, KMS y respaldo antes de publicar.', action: domainAction(), button: 'Revisar seguridad', path: '/mx/ops_center', icon: Lock, state: infraState.value },
  { id: 'compliance', title: 'Legal y retiros', description: 'Sube documentos, termina AML y prepara el proceso de retiro.', action: gateAction('G7', 'G9'), button: 'Revisar cumplimiento', path: '/mx/config_center', icon: DocumentChecked, state: groupState(['G7', 'G9']) },
  { id: 'publish', title: 'Publicar', description: 'Solo aparece listo cuando todas las comprobaciones y autorizaciones son válidas.', action: publishAction(), button: 'Ver comprobaciones', path: '/mx/config_center', icon: Promotion, state: publishState.value },
])

const gateRows = computed(() => dash.value?.gates || [])
const checks = computed(() => dash.value?.checks || [])
const totalChecks = computed(() => checks.value.length || 0)
const readyChecks = computed(() => checks.value.filter((x) => x.status === 'ok').length)
const pendingGates = computed(() => gateRows.value.filter((x) => x.state !== 'AUTHORIZED').length)
const overallType = computed(() => dash.value?.summary === 'ok' ? 'success' : 'warning')
const overallLabel = computed(() => dash.value?.summary === 'ok' ? 'Listo para revisar' : 'Faltan pasos')
const infraState = computed(() => {
  const kmsOk = infra.value.kms?.healthy === true
  const agentOk = infra.value.agent?.configured === true
  const backupOk = infra.value.backup?.enabled === true
  return kmsOk && agentOk && backupOk ? 'ready' : 'pending'
})
const infraLabel = computed(() => infraState.value === 'ready' ? 'Listo' : 'Pendiente')
const publishState = computed(() => dash.value?.summary === 'ok' && pendingGates.value === 0 ? 'ready' : 'pending')
const nextTask = computed(() => tasks.value.find((task) => task.state !== 'ready'))

function gateState(id) { return gateRows.value.find((x) => x.id === id)?.state === 'AUTHORIZED' ? 'ready' : (gateRows.value.find((x) => x.id === id)?.state === 'READY' ? 'review' : 'pending') }
function groupState(ids) { return ids.every((id) => gateState(id) === 'ready') ? 'ready' : (ids.some((id) => gateState(id) === 'review') ? 'review' : 'pending') }
function taskLabel(task) { return task.state === 'ready' ? 'Listo' : (task.state === 'review' ? 'Revisar' : 'Pendiente') }
function taskType(task) { return task.state === 'ready' ? 'success' : (task.state === 'review' ? 'warning' : 'info') }
function gateAction(...ids) {
  const pending = ids.filter((id) => gateState(id) !== 'ready')
  return pending.length ? `Falta revisar ${pending.join(', ')}` : 'Comprobado'
}
function domainAction() { return infraState.value === 'ready' ? 'Comprobado' : 'Faltan dominio, KMS, agente o respaldo' }
function publishAction() { return publishState.value === 'ready' ? 'Listo para aprobación' : 'No se puede publicar todavía' }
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
h1 { margin: 0; color: #243042; font-size: 30px; }
.intro { max-width: 720px; margin: 10px 0 0; color: #687386; line-height: 1.6; }
.next-alert { margin-bottom: 18px; }
.next-alert .el-button { margin-left: 12px; }
.task-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
.task-card { min-height: 220px; }
.task-top { display: flex; align-items: center; justify-content: space-between; }
.task-icon { display: grid; place-items: center; width: 42px; height: 42px; border-radius: 12px; color: #8a5a19; background: #fff1d8; }
.task-card h2 { margin: 16px 0 8px; font-size: 19px; color: #243042; }
.task-card p { min-height: 44px; margin: 0 0 12px; color: #687386; line-height: 1.5; }
.task-detail { min-height: 22px; margin-bottom: 14px; color: #8a5a19; font-size: 13px; font-weight: 600; }
.summary-card { margin-top: 18px; }
.summary-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
.summary-grid div { padding: 12px; border-radius: 10px; background: #f7f8fa; }
.summary-grid span, .summary-grid strong { display: block; }
.summary-grid span { color: #7b8493; font-size: 12px; }
.summary-grid strong { margin-top: 6px; color: #243042; font-size: 16px; }
@media (max-width: 1000px) { .task-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } .summary-grid { grid-template-columns: repeat(2, 1fr); } }
@media (max-width: 640px) { .launch-page { padding: 16px; } .hero { display: block; } .hero .el-tag { margin-top: 14px; } .task-grid { grid-template-columns: 1fr; } }
</style>
