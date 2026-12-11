<template>
  <div class="kyc-review">
    <el-card class="table-card">
      <template #header>
        <div class="header-row">
          <b>身份认证审核</b>
          <span class="sub">按状态查看认证申请；驳回需要填写理由</span>
          <div class="queue-switch">
            <el-button v-for="tab in tabs" :key="tab.value" size="small" :type="status === tab.value ? 'primary' : 'default'" @click="switchStatus(tab.value)">{{ tab.label }}</el-button>
          </div>
        </div>
      </template>

      <el-table v-if="loading || rows.length" :data="rows" v-loading="loading" border stripe max-height="600">
        <el-table-column prop="member_id" label="会员 ID" width="110" />
        <el-table-column prop="full_name" label="姓名" min-width="160" show-overflow-tooltip />
        <el-table-column prop="doc_type" label="证件类型" width="130" />
        <el-table-column label="状态" width="100">
          <template #default="{ row }">
            <el-tag :type="STATUS[row.status] ? STATUS[row.status].type : 'info'" size="small">{{ STATUS[row.status] ? STATUS[row.status].label : row.status }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="created_at" label="提交时间" width="170" />
        <el-table-column label="驳回理由" min-width="160" show-overflow-tooltip>
          <template #default="{ row }">{{ row.reject_reason || '—' }}</template>
        </el-table-column>
        <el-table-column label="操作" width="220" fixed="right">
          <template #default="{ row }">
            <el-button link size="small" @click="viewImage(row)">查看证件</el-button>
            <template v-if="row.status === 'pending'">
              <el-button type="success" link size="small" @click="review(row, 'approved')">批准</el-button>
              <el-button type="danger" link size="small" @click="review(row, 'rejected')">驳回</el-button>
            </template>
          </template>
        </el-table-column>
      </el-table>
      <el-empty v-else :description="EMPTY_TEXT[status] || '暂无认证申请'" />
    </el-card>

    <el-dialog v-model="imageVisible" :title="'证件照片 · 会员 ' + (imageRow?.member_id || '')" width="720px" @closed="revokeImage">
      <div v-loading="imageLoading" class="image-stage">
        <el-image
          v-if="imageUrl"
          :src="imageUrl"
          :preview-src-list="[imageUrl]"
          preview-teleported
          fit="contain"
          alt="证件照片"
          class="image-self"
        />
        <el-empty v-else-if="!imageLoading" :description="imageError || '没有可显示的证件照片'" :image-size="90" />
      </div>
      <div class="image-meta">
        会员 {{ imageRow?.member_id }} · {{ imageRow?.full_name || '—' }} · {{ imageRow?.doc_type || '—' }}
        <span class="image-hint">点击照片可放大；每次查看都会记入审计日志</span>
      </div>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { ElMessageBox } from 'element-plus'
import api from '../../utils/api'

const tabs = [
  { value: 'pending', label: '待审' },
  { value: 'approved', label: '已通过' },
  { value: 'rejected', label: '已拒绝' },
]
const STATUS = {
  pending: { label: '待审', type: 'warning' },
  approved: { label: '已通过', type: 'success' },
  rejected: { label: '已拒绝', type: 'danger' },
}
const EMPTY_TEXT = {
  pending: '暂无待审的认证申请',
  approved: '暂无已通过的认证申请',
  rejected: '暂无已拒绝的认证申请',
}
const status = ref('pending')
const rows = ref([])
const loading = ref(false)

const imageVisible = ref(false)
const imageLoading = ref(false)
const imageUrl = ref('')
const imageError = ref('')
const imageRow = ref(null)
let objectUrl = ''
// 证件照不留在内存里：关掉弹窗即释放
const revokeImage = () => { if (objectUrl) URL.revokeObjectURL(objectUrl); objectUrl = ''; imageUrl.value = '' }

// 证件照在私有目录，<img> 带不了登录头：用带鉴权的请求取回再显示；每次查看服务端都记审计
async function viewImage(row) {
  imageRow.value = row
  imageError.value = ''
  revokeImage()
  imageVisible.value = true
  imageLoading.value = true
  try {
    const res = await api.get(`/kyc/${row.member_id}/image`, { responseType: 'blob', silent: true })
    if (!(res.data instanceof Blob) || !res.data.size) throw Object.assign(new Error('empty'), { status: 404 })
    objectUrl = URL.createObjectURL(res.data)
    imageUrl.value = objectUrl
  } catch (e) {
    imageError.value = e.status === 404 ? '该会员还没有上传证件照片，或文件已按保留期清理' : '证件照片加载失败，请稍后重试'
  } finally {
    imageLoading.value = false
  }
}

async function load() {
  loading.value = true
  try {
    const r = await api.get('/kyc/queue', { params: { status: status.value } })
    rows.value = r.data?.items || []
  } catch (e) { /* 拦截器已提示 */ }
  loading.value = false
}

function switchStatus(value) {
  if (status.value === value) return
  status.value = value
  load()
}

async function review(row, decision) {
  let reason = ''
  if (decision === 'rejected') {
    try {
      const { value } = await ElMessageBox.prompt('请填写驳回理由，会员会看到这段说明', '驳回认证', {
        type: 'warning',
        inputValidator: (v) => (String(v || '').trim() ? true : '请输入驳回理由'),
      })
      reason = value.trim()
    } catch (e) { return }
  }
  try {
    await api.post(`/kyc/${row.member_id}/review`, { decision, reason })
    await load()
  } catch (e) { /* 拦截器已提示 */ }
}

onMounted(load)
</script>

<style scoped>
.kyc-review { padding: 4px; }
.header-row { display: flex; align-items: center; gap: 10px; }
.sub { color: var(--el-text-color-secondary); font-size: 12px; font-weight: normal; }
.queue-switch { margin-left: auto; display: flex; gap: 8px; }
.queue-switch .el-button + .el-button { margin-left: 0; }
.image-stage { min-height: 260px; display: flex; align-items: center; justify-content: center; }
.image-self { max-height: 65vh; width: 100%; }
.image-meta { margin-top: 10px; display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px; color: var(--el-text-color-regular); font-size: 13px; }
.image-hint { color: var(--el-text-color-secondary); font-size: 12px; }
</style>
