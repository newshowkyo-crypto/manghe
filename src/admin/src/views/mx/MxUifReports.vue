<template>
  <section class="uif">
    <h2>UIF 申报</h2>
    <div class="dates">
      <label>开始日期<input v-model="from" type="date"></label>
      <label>结束日期<input v-model="to" type="date"></label>
      <el-button type="primary" @click="download">导出 CSV</el-button>
    </div>
    <table v-if="rows.length">
      <tr v-for="row in rows" :key="row.cashout_id">
        <td>{{ row.cashout_id }}</td><td>{{ row.amount_cents }}</td><td>{{ row.clabe_name }}</td>
      </tr>
    </table>
  </section>
</template>
<script setup>import { ref, onMounted } from 'vue'; import api from '../../utils/api'; const rows=ref([]); const from=ref(''); const to=ref(''); async function load(){ const r=await api.get('/uif/export.csv',{params:{from:from.value,to:to.value},responseType:'blob'}); if(r?.data instanceof Blob)return; } async function download(){ const r=await api.get('/uif/export.csv',{params:{from:from.value,to:to.value},responseType:'blob'}); const url=URL.createObjectURL(r.data); const a=document.createElement('a'); a.href=url; a.download='uif-reports.csv'; a.click(); URL.revokeObjectURL(url) } onMounted(load)</script>
<style scoped>
.dates { display: flex; align-items: end; flex-wrap: wrap; gap: 16px; }
label { display: grid; gap: 8px; color: var(--el-text-color-regular); font-size: 14px; }
input { height: 36px; padding: 0 12px; border: 1px solid var(--el-border-color); border-radius: 6px; font: inherit; }
.dates .el-button { height: 36px; }
</style>
