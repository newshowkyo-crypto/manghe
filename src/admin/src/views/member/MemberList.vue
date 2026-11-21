<template>
  <div>
    <el-card>
      <template #header>
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span>Customer List</span>
          <el-input v-model="search" placeholder="SearchPhone" style="width:200px" @keyup.enter="handleSearch" />
        </div>
      </template>
      <el-table :data="list" border v-loading="loading">
        <el-table-column prop="id" label="ID" width="60" />
        <el-table-column prop="mobile" label="Phone" width="130" />
        <el-table-column prop="nickname" label="Nickname" />
        <el-table-column prop="balance" label="Balance" width="100">
          <template #default="{ row }">{{ formatMoney(row.balance) }}</template>
        </el-table-column>
        <el-table-column prop="integral" label="Points" width="80" />
        <el-table-column prop="status" label="Status" width="80">
          <template #default="{ row }">
            <el-tag :type="row.status === 1 ? 'success' : 'danger'">
              {{ row.status === 1 ? 'Normal' : 'Disabled' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="created_at" label="RegisterTime" width="160" />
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
const search = ref('')
const loading = ref(false)
const total = ref(0)
const page = ref(1)
const pageSize = 20

const formatMoney = (val) => {
  if (!val) return '¥0.00'
  return '¥' + (Number(val) / 100).toFixed(2)
}

const loadList = async () => {
  loading.value = true
  try {
    const params = { page: page.value, limit: pageSize }
    if (search.value) params.mobile = search.value
    const res = await api.get('/member/list', { params })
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

const handleSearch = () => {
  page.value = 1
  loadList()
}

const handlePageChange = (p) => {
  page.value = p
  loadList()
}

onMounted(() => {
  loadList()
})
</script>
