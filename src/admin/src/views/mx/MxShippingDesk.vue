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
        <el-table-column label="操作" width="230" fixed="right">
          <template #default="{ row }">
            <el-button link size="small" @click="openDetail(row)">详情</el-button>
            <el-button type="warning" link size="small" @click="mark(row)">标记异常</el-button>
            <el-button v-if="!row.label_no" type="danger" link size="small" @click="cancel(row)">取消发货</el-button>
          </template>
        </el-table-column>
      </el-table>
      <el-empty v-else description="该队列暂无发货单" />
      <el-pagination v-if="total > limit" class="pagination" layout="total, prev, pager, next"
        :current-page="page" :page-size="limit" :total="total" @current-change="load" />
    </el-card>

    <el-dialog v-model="detailVisible" :title="'发货单 ' + (detail?.shipping_id || '')" width="680px">
      <div v-loading="detailLoading" class="detail-body">
      <el-descriptions v-if="detail" :column="2" border size="small">
        <el-descriptions-item label="状态">
          <span class="status-tags">
            <el-tag :type="STATUS_TYPE[detail.status] || 'info'" size="small">{{ STATUS_LABEL[detail.status] || detail.status }}</el-tag>
            <el-tag v-if="detail.incident_flag" type="danger" size="small">有异常</el-tag>
          </span>
        </el-descriptions-item>
        <el-descriptions-item label="运单号">{{ detail.label_no || '—' }}</el-descriptions-item>
        <el-descriptions-item label="奖品">{{ detail.goods_name || '—' }}</el-descriptions-item>
        <el-descriptions-item label="承运商">{{ detail.carrier || '—' }}</el-descriptions-item>
        <el-descriptions-item label="收件人">{{ detail.recipient_name || '—' }}</el-descriptions-item>
        <el-descriptions-item label="联系电话">{{ detail.recipient_phone || '—' }}</el-descriptions-item>
        <el-descriptions-item label="地址" :span="2">{{ fullAddress(detail) || '—' }}</el-descriptions-item>
        <el-descriptions-item label="运费">{{ detail.fee == null ? '—' : 'MX$ ' + (Number(detail.fee) / 100).toFixed(2) }}</el-descriptions-item>
        <el-descriptions-item label="创建时间">{{ detail.created_at || '—' }}</el-descriptions-item>
        <el-descriptions-item label="失败原因" :span="2">{{ detail.failure_reason || '—' }}</el-descriptions-item>
        <el-descriptions-item label="异常备注" :span="2">{{ detail.incident_note || '—' }}</el-descriptions-item>
      </el-descriptions>
      <div v-if="track" class="track">
        <h4>物流进度</h4>
        <el-steps :active="trackIndex" finish-status="success" align-center>
          <el-step v-for="s in track.steps" :key="s.state" :title="STATUS_LABEL[s.state] || s.state" />
        </el-steps>
      </div>
      </div>
      <template #footer>
        <el-button @click="detailVisible = false">关闭</el-button>
        <el-button :loading="trackLoading" @click="loadTrack">查看物流进度</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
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
const STATUS_LABEL = { creating: '待创建', queued: '已创建', picked: '已揽收', in_transit: '运输中', delivered: '已签收', failed: '失败', cancelled: '已取消' }
const STATUS_TYPE = { creating: 'warning', queued: 'primary', picked: 'primary', in_transit: 'primary', delivered: 'success', failed: 'danger', cancelled: 'info' }

// 详情：地址与电话在接口侧已脱敏（运营只需要识别单据，不需要完整联系方式）
const detailVisible = ref(false)
const detailLoading = ref(false)
const detail = ref(null)
const track = ref(null)
const trackLoading = ref(false)
const trackIndex = computed(() => {
  const steps = track.value?.steps || []
  const current = steps.findIndex((s) => s.current)
  return current < 0 ? (steps.length ? steps.length : 0) : current + 1
})
const fullAddress = (d) => [d.recipient_state, d.recipient_city, d.recipient_district, d.recipient_street, d.recipient_postcode].filter(Boolean).join(' ')

async function openDetail(row) {
  detail.value = null
  track.value = null
  detailVisible.value = true
  detailLoading.value = true
  try {
    const r = await api.get('/shipping/detail', { params: { shipping_id: row.shipping_id } })
    detail.value = r.data || null
  } catch (e) { /* 拦截器已提示 */ }
  detailLoading.value = false
}

async function loadTrack() {
  if (!detail.value) return
  trackLoading.value = true
  try {
    const r = await api.get('/shipping/track', { params: { shipping_id: detail.value.shipping_id } })
    track.value = r.data?.track || null
  } catch (e) { /* 拦截器已提示 */ }
  trackLoading.value = false
}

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
.track { margin-top: 18px; }
.detail-body { min-height: 120px; }
.track h4 { margin: 0 0 14px; font-size: 14px; font-weight: 600; }
.pagination { margin-top: 12px; display: flex; justify-content: flex-end; }
</style>
