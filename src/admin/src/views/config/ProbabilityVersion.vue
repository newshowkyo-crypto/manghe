<template>
  <div>
    <el-card>
      <template #header>
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span>ProbabilityVersionSnapshot</span>
          <el-button type="primary" @click="loadList">Refresh</el-button>
        </div>
      </template>
      <el-table :data="list" border v-loading="loading">
        <el-table-column prop="id" label="ID" width="60" />
        <el-table-column prop="version_code" label="Version" width="140" />
        <el-table-column prop="name" label="Name" width="140" />
        <el-table-column prop="odds_group_id" label="ProbabilityGroupID" width="100" />
        <el-table-column prop="rate_sum" label="ProbabilityTotaland" width="100" />
        <el-table-column prop="snapshot_hash" label="Snapshot Hash" width="180" show-overflow-tooltip />
        <el-table-column prop="is_active" label="Status" width="80">
          <template #default="{ row }">
            <el-tag :type="row.is_active === 1 ? 'success' : 'info'">
              {{ row.is_active === 1 ? 'EffectiveMedium' : 'Inactive' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="operator" label="ActionsUser" width="100" />
        <el-table-column prop="effective_time" label="EffectiveTime" width="160" />
        <el-table-column prop="created_at" label="Created At" width="160" />
      </el-table>
      <el-pagination
        v-if="total > 0"
        style="margin-top: 16px; display: flex; justify-content: flex-end"
        :current-page="page"
        :page-size="pageSize"
        :total="total"
        layout="total, prev, pager, next"
        @current-change="handlePageChange"
      />
    </el-card>
  </div>
</template>
<script setup>
import { ref, onMounted } from 'vue'
import api from '../../utils/api'

const list = ref([])
const loading = ref(false)
const total = ref(0)
const page = ref(1)
const pageSize = 20

const loadList = async () => {
  loading.value = true
  try {
    const res = await api.get('/probability_version/list', {
      params: { page: page.value, limit: pageSize },
    })
    if (res.code === 0) {
      list.value = res.data || []
      total.value = res.count || 0
    }
  } catch (e) {
    list.value = []
    total.value = 0
  } finally {
    loading.value = false
  }
}

const handlePageChange = (p) => {
  page.value = p
  loadList()
}

onMounted(() => {
  loadList()
})
</script>
