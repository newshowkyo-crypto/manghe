<template>
  <div>
    <el-card>
      <template #header>
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span>Blind Box Goods Management</span>
          <el-button type="primary" @click="loadList">Refresh</el-button>
        </div>
      </template>
      <el-table :data="list" border style="width: 100%" v-loading="loading">
        <el-table-column prop="id" label="ID" width="60" />
        <el-table-column prop="box_id" label="Blind BoxID" width="80" />
        <el-table-column prop="goods_name" label="ProductName" />
        <el-table-column prop="goods_level" label="Level" width="80" />
        <el-table-column prop="goods_image" label="Image" width="100">
          <template #default="{ row }">
            <el-image v-if="row.goods_image" :src="row.goods_image" style="width: 50px; height: 50px" fit="cover" />
          </template>
        </el-table-column>
        <el-table-column prop="rate" label="Probability" width="80" />
        <el-table-column prop="stock" label="Stock" width="80" />
        <el-table-column prop="prize_value" label="Value" width="80">
          <template #default="{ row }">{{ formatMoney(row.prize_value) }}</template>
        </el-table-column>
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
  // N47：金额按本站口径显示（MXN 主单位，无 ¥）
  if (!val) return 'MXN 0.00'
  return 'MXN ' + (Number(val) / 100).toFixed(2)
}

const loadList = async () => {
  loading.value = true
  try {
    const res = await api.get('/blind_box_goods/list', {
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
