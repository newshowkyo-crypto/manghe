<template><section class="mxpage">
  <h2>Movimientos de billetera</h2>
  <el-form inline>
    <el-form-item label="Miembro"><el-input v-model="f.member_id" placeholder="ID" style="width:110px" /></el-form-item>
    <el-form-item label="Fondo">
      <el-select v-model="f.pool" clearable placeholder="Ambos" style="width:140px">
        <el-option label="Saldo (balance)" value="balance" /><el-option label="Efectivo (prize_cash)" value="prize_cash" />
      </el-select>
    </el-form-item>
    <el-form-item label="Origen"><el-input v-model="f.source" placeholder="deposit / recycle / …" style="width:150px" /></el-form-item>
    <el-form-item label="Desde"><el-input v-model="f.from" placeholder="AAAA-MM-DD" style="width:140px" /></el-form-item>
    <el-form-item label="Hasta"><el-input v-model="f.to" placeholder="AAAA-MM-DD" style="width:140px" /></el-form-item>
    <el-form-item><el-button type="primary" @click="load">Buscar</el-button></el-form-item>
    <el-form-item><el-button :loading="reconciling" @click="reconcile">Conciliar</el-button></el-form-item>
  </el-form>
  <el-alert v-if="reconcileResult" :type="reconcileResult.mismatch_count === 0 ? 'success' : 'warning'" :closable="false" style="margin-bottom:12px">
    <template v-if="reconcileResult.mismatch_count === 0">Sin discrepancias: {{ reconcileResult.checked_members }} socios verificados.</template>
    <template v-else>Socios sin cuadrar: {{ reconcileResult.mismatch_count }} — {{ reconcileResult.mismatches.map((m) => m.member_id).join(', ') }}</template>
  </el-alert>
  <el-table :data="rows" v-loading="loading" size="small" border>
    <el-table-column prop="created_at" label="Fecha" width="170" />
    <el-table-column prop="member_id" label="Miembro" width="90" />
    <el-table-column prop="pool" label="Fondo" width="100" />
    <el-table-column label="Dirección" width="90">
      <template #default="{ row }">{{ row.direction === 'credit' ? 'Abono' : 'Cargo' }}</template>
    </el-table-column>
    <el-table-column label="Monto" width="130">
      <template #default="{ row }">{{ signOf(row) }}{{ fmtMoney(row.amount_cents, row.currency_code) }}</template>
    </el-table-column>
    <el-table-column prop="source" label="Origen" width="120" />
    <el-table-column prop="biz_ref" label="Referencia" min-width="160" />
    <el-table-column label="Saldo tras movimiento" width="150">
      <template #default="{ row }">{{ fmtMoney(row.balance_after_cents, row.currency_code) }}</template>
    </el-table-column>
  </el-table>
  <el-pagination v-if="total > 0" style="margin-top:12px;justify-content:flex-end" layout="total, prev, pager, next"
    :current-page="page" :page-size="limit" :total="total" @current-change="(p) => { page = p; load() }" />
</section></template>
<script setup>
import { ref, onMounted } from 'vue'
import api from '../../utils/api'
const rows = ref([]); const total = ref(0); const page = ref(1); const limit = 20; const loading = ref(false)
const reconciling = ref(false); const reconcileResult = ref(null)
const f = ref({ member_id: '', pool: '', source: '', from: '', to: '' })
const fmtMoney = (cents, currency) => {
  if (cents == null) return '—'
  return (currency || 'MXN') + ' ' + (Number(cents) / 100).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
const signOf = (row) => (row.direction === 'credit' ? '+' : '−')
async function load() {
  loading.value = true
  try {
    const params = { page: page.value, limit }
    for (const k of ['member_id', 'pool', 'source', 'from', 'to']) if (f.value[k]) params[k] = f.value[k]
    const r = await api.get('/wallet_ledger/list', { params })
    rows.value = (r.data && r.data.list) || []; total.value = (r.data && r.data.total) || 0
  } catch (e) { /* interceptor */ }
  loading.value = false
}
async function reconcile() {
  reconciling.value = true
  try {
    const r = await api.get('/wallet_ledger/reconcile')
    reconcileResult.value = (r.data && r.data.checked_members !== undefined) ? r.data : (r.data || null)
  } catch (e) { /* interceptor */ }
  reconciling.value = false
}
onMounted(load)
</script>
<style scoped>.mxpage{padding:16px}</style>
