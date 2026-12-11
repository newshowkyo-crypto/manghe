<template>
  <div class="opens-page">
    <el-card class="table-card">
      <template #header>
        <div class="header-row">
          <b>开箱记录</b>
          <span class="sub">按会员、盒子或日期范围查询开箱流水</span>
        </div>
      </template>

      <el-form inline class="filters" @submit.prevent>
        <el-form-item label="会员"><el-input v-model="f.member_id" placeholder="会员 ID" clearable style="width:130px" /></el-form-item>
        <el-form-item label="盒子"><el-input v-model="f.box_id" placeholder="盒子 ID" clearable style="width:130px" /></el-form-item>
        <el-form-item label="开始"><el-date-picker v-model="f.from" type="date" value-format="YYYY-MM-DD" placeholder="开始日期" style="width:150px" /></el-form-item>
        <el-form-item label="结束"><el-date-picker v-model="f.to" type="date" value-format="YYYY-MM-DD" placeholder="结束日期" style="width:150px" /></el-form-item>
        <el-form-item>
          <el-button type="primary" @click="search">搜索</el-button>
        </el-form-item>
      </el-form>

      <el-table :data="rows" v-loading="loading" border stripe max-height="600">
        <el-table-column prop="created_at" label="时间" width="170" />
        <el-table-column prop="member_id" label="会员" width="90" />
        <el-table-column prop="box_id" label="盒子" width="80" />
        <el-table-column prop="box_name" label="盒子名称" min-width="160" show-overflow-tooltip />
        <el-table-column prop="goods_id" label="奖品 ID" width="100" />
        <el-table-column prop="goods_name" label="奖品" min-width="160" show-overflow-tooltip />
        <el-table-column prop="open_id" label="流水号" min-width="200" show-overflow-tooltip />
      </el-table>
      <el-pagination v-if="total > 0" class="pagination" layout="total, prev, pager, next"
        :current-page="page" :page-size="limit" :total="total" @current-change="(p) => { page = p; load() }" />
    </el-card>
  </div>
</template>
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
function search() {
  page.value = 1
  load()
}
onMounted(load)
</script>
<style scoped>
.opens-page { padding: 4px; }
.header-row { display: flex; align-items: center; gap: 10px; }
.sub { color: var(--el-text-color-secondary); font-size: 12px; font-weight: normal; }
.pagination { margin-top: 12px; display: flex; justify-content: flex-end; }
</style>
