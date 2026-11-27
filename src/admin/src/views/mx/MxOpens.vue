<template><section class="mxpage">
  <h2>Aperturas</h2>
  <el-form inline>
    <el-form-item label="Miembro"><el-input v-model="f.member_id" placeholder="ID" style="width:110px" /></el-form-item>
    <el-form-item label="Caja"><el-input v-model="f.box_id" placeholder="ID" style="width:110px" /></el-form-item>
    <el-form-item label="Desde"><el-input v-model="f.from" placeholder="AAAA-MM-DD" style="width:140px" /></el-form-item>
    <el-form-item label="Hasta"><el-input v-model="f.to" placeholder="AAAA-MM-DD" style="width:140px" /></el-form-item>
    <el-form-item><el-button type="primary" @click="load">Buscar</el-button></el-form-item>
  </el-form>
  <el-table :data="rows" v-loading="loading" size="small" border>
    <el-table-column prop="created_at" label="Fecha" width="170" />
    <el-table-column prop="member_id" label="Miembro" width="90" />
    <el-table-column prop="box_id" label="Caja" width="80" />
    <el-table-column prop="box_name" label="Nombre de la caja" min-width="160" />
    <el-table-column prop="goods_id" label="Premio (slot)" width="110" />
    <el-table-column prop="goods_name" label="Premio" min-width="160" />
    <el-table-column prop="open_id" label="open_id" min-width="220" />
  </el-table>
  <el-pagination v-if="total > 0" style="margin-top:12px;justify-content:flex-end" layout="total, prev, pager, next"
    :current-page="page" :page-size="limit" :total="total" @current-change="(p) => { page = p; load() }" />
</section></template>
<script setup>
import { ref, onMounted } from 'vue'
import api from '../../utils/api'
const rows = ref([]); const total = ref(0); const page = ref(1); const limit = 20; const loading = ref(false)
const f = ref({ member_id: '', box_id: '', from: '', to: '' })
async function load() {
  loading.value = true
  try {
    const params = { page: page.value, limit }
    for (const k of ['member_id', 'box_id', 'from', 'to']) if (f.value[k]) params[k] = f.value[k]
    const r = await api.get('/opens/list', { params })
    rows.value = (r.data && r.data.list) || []; total.value = (r.data && r.data.total) || 0
  } catch (e) { /* interceptor */ }
  loading.value = false
}
onMounted(load)
</script>
<style scoped>.mxpage{padding:16px}</style>
