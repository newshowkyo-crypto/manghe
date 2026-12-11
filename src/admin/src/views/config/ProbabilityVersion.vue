<template>
  <div>
    <el-card>
      <template #header>
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span>概率版本快照</span>
          <el-button type="primary" @click="loadList">刷新</el-button>
        </div>
      </template>
      <el-table :data="list" border v-loading="loading">
        <el-table-column prop="id" label="ID" width="60" />
        <el-table-column prop="version_code" label="版本号" width="140" />
        <el-table-column prop="name" label="名称" min-width="140" show-overflow-tooltip />
        <el-table-column prop="odds_group_id" label="概率组 ID" width="100" />
        <el-table-column prop="rate_sum" label="概率总和" width="100" />
        <el-table-column prop="snapshot_hash" label="快照哈希" min-width="180" show-overflow-tooltip />
        <el-table-column prop="is_active" label="状态" width="90">
          <template #default="{ row }">
            <el-tag :type="row.is_active === 1 ? 'success' : 'info'">
              {{ row.is_active === 1 ? '生效中' : '未生效' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="operator" label="操作人" width="100" show-overflow-tooltip />
        <el-table-column prop="effective_time" label="生效时间" width="160" />
        <el-table-column prop="created_at" label="创建时间" width="160" />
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
