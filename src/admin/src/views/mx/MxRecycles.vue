<template><section class="mxpage">
  <h2>Reciclajes</h2>
  <el-form inline>
    <el-form-item label="Miembro"><el-input v-model="f.member_id" placeholder="ID" style="width:110px" /></el-form-item>
    <el-form-item label="Caja"><el-input v-model="f.box_id" placeholder="ID" style="width:110px" /></el-form-item>
    <el-form-item label="Desde"><el-input v-model="f.from" placeholder="AAAA-MM-DD" style="width:140px" /></el-form-item>
    <el-form-item label="Hasta"><el-input v-model="f.to" placeholder="AAAA-MM-DD" style="width:140px" /></el-form-item>
    <el-form-item><el-button type="primary" @click="load">Buscar</el-button></el-form-item>
  </el-form>
  <el-table :data="rows" v-loading="loading" size="small" border>
    <el-table-column prop="recycled_at" label="Fecha de reciclaje" width="170" />
    <el-table-column prop="member_id" label="Miembro" width="90" />
    <el-table-column prop="goods_name" label="Premio" min-width="180" />
    <el-table-column label="Valor base" width="120">
      <template #default="{ row }">{{ fmtMoney(row.value_basis, 'MXN') }}</template>
    </el-table-column>
    <el-table-column prop="fulfill_type" label="Entrega" width="100" />
    <el-table-column label="Tasa" width="90">
      <template #default="{ row }">{{ row.rate_bps != null ? (row.rate_bps / 100).toFixed(2) + '%' : '—' }}</template>
    </el-table-column>
    <el-table-column label="Abono" width="130">
      <template #default="{ row }">{{ row.amount_cents != null ? fmtMoney(row.amount_cents, 'MXN') : '—' }}</template>
    </el-table-column>
    <el-table-column prop="ledger_id" label="Folio de flujo" width="110" />
  </el-table>
  <el-pagination v-if="total > 0" style="margin-top:12px;justify-content:flex-end" layout="total, prev, pager, next"
    :current-page="page" :page-size="limit" :total="total" @current-change="(p) => { page = p; load() }" />
</section></template>
<script setup>
import { ref, onMounted } from 'vue'
import api from '../../utils/api'
const rows = ref([]); const total = ref(0); const page = ref(1); const limit = 20; const loading = ref(false)
const f = ref({ member_id: '', box_id: '', from: '', to: '' })
// 金额按主单位显示；行内没有币种列，MX 回购流水都是 MXN 分（回收率按 mx_meta 折算）
const fmtMoney = (cents, currency) => {
  if (cents == null) return '—'
  return (currency || 'MXN') + ' ' + (Number(cents) / 100).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
async function load() {
  loading.value = true
  try {
    const params = { page: page.value, limit }
    for (const k of ['member_id', 'box_id', 'from', 'to']) if (f.value[k]) params[k] = f.value[k]
    const r = await api.get('/recycles/list', { params })
    rows.value = (r.data && r.data.list) || []; total.value = (r.data && r.data.total) || 0
  } catch (e) { /* interceptor */ }
  loading.value = false
}
onMounted(load)
</script>
<style scoped>.mxpage{padding:16px}</style>
