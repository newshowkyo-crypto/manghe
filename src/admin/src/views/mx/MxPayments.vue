<template><section class="mxpage">
  <h2>Pagos</h2>
  <el-form inline>
    <el-form-item label="Miembro"><el-input v-model="f.member_id" placeholder="ID" style="width:110px" /></el-form-item>
    <el-form-item label="Estado">
      <el-select v-model="f.status" clearable placeholder="Todos" style="width:140px">
        <el-option label="pending" value="pending" /><el-option label="paid" value="paid" />
        <el-option label="expired" value="expired" /><el-option label="failed" value="failed" />
      </el-select>
    </el-form-item>
    <el-form-item label="Canal"><el-input v-model="f.channel" placeholder="spei / oxxo" style="width:120px" /></el-form-item>
    <el-form-item label="Desde"><el-input v-model="f.from" placeholder="AAAA-MM-DD" style="width:140px" /></el-form-item>
    <el-form-item label="Hasta"><el-input v-model="f.to" placeholder="AAAA-MM-DD" style="width:140px" /></el-form-item>
    <el-form-item><el-button type="primary" @click="load">Buscar</el-button></el-form-item>
  </el-form>
  <el-table :data="rows" v-loading="loading" size="small" border>
    <el-table-column prop="created_at" label="Creado" width="170" />
    <el-table-column prop="paid_at" label="Pagado" width="170" />
    <el-table-column prop="member_id" label="Miembro" width="90" />
    <el-table-column prop="channel" label="Canal" width="90" />
    <el-table-column label="Monto" width="130">
      <template #default="{ row }">{{ fmtMoney(row.amount, row.currency) }}</template>
    </el-table-column>
    <el-table-column label="Bonificación" width="130">
      <template #default="{ row }">{{ row.bonus ? fmtMoney(row.bonus, row.currency) : '—' }}</template>
    </el-table-column>
    <el-table-column prop="currency" label="Moneda" width="80" />
    <el-table-column prop="status" label="Estado" width="90" />
    <el-table-column prop="provider_txn_id" label="TXN del proveedor" min-width="200" />
    <el-table-column prop="country_code" label="País" width="70" />
  </el-table>
  <el-pagination v-if="total > 0" style="margin-top:12px;justify-content:flex-end" layout="total, prev, pager, next"
    :current-page="page" :page-size="limit" :total="total" @current-change="(p) => { page = p; load() }" />
</section></template>
<script setup>
import { ref, onMounted } from 'vue'
import api from '../../utils/api'
const rows = ref([]); const total = ref(0); const page = ref(1); const limit = 20; const loading = ref(false)
const f = ref({ member_id: '', status: '', channel: '', from: '', to: '' })
const fmtMoney = (minor, currency) => {
  if (minor == null) return '—'
  return (currency || '') + ' ' + (Number(minor) / 100).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
async function load() {
  loading.value = true
  try {
    const params = { page: page.value, limit }
    for (const k of ['member_id', 'status', 'channel', 'from', 'to']) if (f.value[k]) params[k] = f.value[k]
    const r = await api.get('/payments/list', { params })
    rows.value = (r.data && r.data.list) || []; total.value = (r.data && r.data.total) || 0
  } catch (e) { /* interceptor */ }
  loading.value = false
}
onMounted(load)
</script>
<style scoped>.mxpage{padding:16px}</style>
