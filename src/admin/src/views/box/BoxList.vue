<template>
  <div>
    <el-card>
      <template #header>
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span>Blind Box List</span>
          <el-button type="primary" @click="loadList">Refresh</el-button>
        </div>
      </template>
      <el-table :data="list" border style="width: 100%" v-loading="loading">
        <el-table-column prop="id" label="ID" width="60" />
        <el-table-column prop="name" label="Name" />
        <el-table-column prop="box_type" label="Type" width="100" />
        <el-table-column prop="price" label="Price" width="80">
          <template #default="{ row }">{{ formatMoney(row.price) }}</template>
        </el-table-column>
        <el-table-column prop="stock" label="Stock" width="80" />
        <el-table-column prop="sales_count" label="Sales" width="80" />
        <el-table-column prop="status" label="Status" width="80">
          <template #default="{ row }">
            <el-tag :type="row.status === 1 ? 'success' : 'info'">
              {{ row.status === 1 ? 'On Sale' : 'Off Sale' }}
            </el-tag>
          </template>
        </el-table-column>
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

const formatMoney = (val) => {
  // N47：金额按本站口径显示（MXN 主单位，无 ¥）；旧字段 price 是元语义的历史列
  if (!val) return 'MXN 0.00'
  return 'MXN ' + (Number(val) / 100).toFixed(2)
}

const loadList = async () => {
  loading.value = true
  try {
    const res = await api.get('/blind_box/list', {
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
