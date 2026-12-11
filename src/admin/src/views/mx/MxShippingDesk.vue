<template>
  <div class="shipping-desk">
    <el-card class="table-card">
      <template #header>
        <div class="header-row">
          <b>发货管理</b>
          <span class="sub">按队列处理发货单；标记异常、取消发货后自动切到对应队列</span>
          <div class="queue-switch">
            <el-button v-for="tab in tabs" :key="tab.value" size="small" :type="status === tab.value ? 'primary' : 'default'" @click="switchQueue(tab.value)">{{ tab.label }}</el-button>
          </div>
        </div>
      </template>

      <el-table v-if="loading || items.length" :data="items" v-loading="loading" border stripe max-height="600">
        <el-table-column label="运单号" min-width="170">
          <template #default="{ row }">{{ row.label_no || row.shipping_id }}</template>
        </el-table-column>
        <el-table-column label="状态" width="160">
          <template #default="{ row }">
            <span class="status-tags">
              <el-tag :type="STATUS_TYPE[row.status] || 'info'" size="small">{{ STATUS_LABEL[row.status] || row.status }}</el-tag>
              <el-tag v-if="row.incident_flag" type="danger" size="small">有异常</el-tag>
            </span>
          </template>
        </el-table-column>
        <el-table-column prop="recipient_name" label="收件人" min-width="140" show-overflow-tooltip />
        <el-table-column label="异常备注" min-width="180" show-overflow-tooltip>
          <template #default="{ row }">{{ row.incident_note || '—' }}</template>
        </el-table-column>
        <el-table-column prop="created_at" label="创建时间" width="170" />
        <el-table-column label="操作" width="170" fixed="right">
          <template #default="{ row }">
            <el-button type="warning" link size="small" @click="mark(row)">标记异常</el-button>
            <el-button v-if="!row.label_no" type="danger" link size="small" @click="cancel(row)">取消发货</el-button>
          </template>
        </el-table-column>
      </el-table>
      <el-empty v-else description="该队列暂无发货单" />
      <el-pagination v-if="total > limit" class="pagination" layout="total, prev, pager, next"
        :current-page="page" :page-size="limit" :total="total" @current-change="load" />
    </el-card>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { ElMessageBox } from 'element-plus'
import api from '../../utils/api'

const items = ref([])
const total = ref(0)
const page = ref(1)
const limit = 50
const loading = ref(false)
const status = ref('creating')
const tabs = [
  { value: 'creating', label: '待创建' },
  { value: 'queued', label: '已创建' },
  { value: 'in_transit', label: '运输中' },
  { value: 'delivered', label: '已签收' },
  { value: 'incident', label: '有异常' },
]
const STATUS_LABEL = { creating: '待创建', queued: '已创建', picked: '运输中', in_transit: '运输中', delivered: '已签收' }
const STATUS_TYPE = { creating: 'warning', queued: 'primary', picked: 'primary', in_transit: 'primary', delivered: 'success' }

async function load() {
  loading.value = true
  try {
    const r = await api.get('/shipping/queue', { params: { status: status.value, page: page.value, limit } })
    items.value = r.data?.items || []
    total.value = r.data?.total || 0
  } catch (e) { /* 拦截器已提示 */ }
  loading.value = false
}

function switchQueue(value) {
  if (status.value === value) return
  status.value = value
  page.value = 1
  load()
}

async function mark(item) {
  let note
  try {
    const { value } = await ElMessageBox.prompt('请填写异常说明，便于后续跟进', '标记异常', {
      type: 'warning',
      inputValidator: (v) => (String(v || '').trim() ? true : '请输入异常说明'),
    })
    note = value.trim()
  } catch (e) { return }
  try {
    await api.post(`/shipping/${item.shipping_id}/incident`, { note })
    status.value = 'incident'
    page.value = 1
    await load()
  } catch (e) { /* 拦截器已提示 */ }
}

async function cancel(item) {
  try {
    await ElMessageBox.confirm('确认取消此发货？', '取消发货', { type: 'warning' })
  } catch (e) { return }
  try {
    await api.post(`/shipping/${item.shipping_id}/cancel`)
    status.value = 'creating'
    page.value = 1
    await load()
  } catch (e) { /* 拦截器已提示 */ }
}

onMounted(load)
</script>

<style scoped>
.shipping-desk { padding: 4px; }
.header-row { display: flex; align-items: center; gap: 10px; }
.sub { color: var(--el-text-color-secondary); font-size: 12px; font-weight: normal; }
.queue-switch { margin-left: auto; display: flex; gap: 8px; }
.queue-switch .el-button + .el-button { margin-left: 0; }
.status-tags { display: inline-flex; gap: 6px; }
.pagination { margin-top: 12px; display: flex; justify-content: flex-end; }
</style>
