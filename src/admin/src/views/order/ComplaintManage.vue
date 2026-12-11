<template>
  <div class="complaint-manage">
    <el-card class="table-card">
      <template #header>
        <div class="header-row">
          <b>意见反馈与投诉</b>
          <span class="sub">顾客在「意见反馈」里提交的内容；回复后顾客可在自己的反馈记录里看到</span>
          <el-button size="small" class="refresh" @click="loadData">刷新</el-button>
        </div>
      </template>

      <div class="filter-bar">
        <el-select v-model="filter.status" placeholder="状态" clearable style="width: 130px">
          <el-option v-for="(label, value) in STATUS_LABEL" :key="value" :label="label" :value="Number(value)" />
        </el-select>
        <el-select v-model="filter.type" placeholder="类型" clearable style="width: 140px">
          <el-option v-for="(label, value) in TYPE_LABEL" :key="value" :label="label" :value="value" />
        </el-select>
        <el-input v-model="filter.keyword" placeholder="订单号 / 会员 ID" clearable style="width: 200px" @keyup.enter="handleSearch" />
        <el-button type="primary" @click="handleSearch">搜索</el-button>
      </div>

      <el-table v-if="loading || list.length" :data="list" v-loading="loading" border stripe>
        <el-table-column prop="id" label="ID" width="64" />
        <el-table-column label="会员" min-width="130" show-overflow-tooltip>
          <template #default="{ row }">
            {{ row.member_nickname || '—' }}<span class="muted"> #{{ row.member_id }}</span>
          </template>
        </el-table-column>
        <el-table-column label="类型" width="96">
          <template #default="{ row }">{{ typeLabel(row.type) }}</template>
        </el-table-column>
        <el-table-column prop="content" label="内容" min-width="220" show-overflow-tooltip />
        <el-table-column label="截图" width="56">
          <template #default="{ row }">{{ imagesOf(row).length || '—' }}</template>
        </el-table-column>
        <el-table-column label="订单号" width="150" show-overflow-tooltip>
          <template #default="{ row }">{{ row.order_no || '—' }}</template>
        </el-table-column>
        <el-table-column label="状态" width="88">
          <template #default="{ row }">
            <el-tag :type="STATUS_TYPE[row.status] || 'info'" size="small">{{ STATUS_LABEL[row.status] || row.status }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="created_at" label="提交时间" width="150" />
        <el-table-column label="操作" width="120" fixed="right">
          <template #default="{ row }">
            <el-button link size="small" @click="openDetail(row)">查看</el-button>
            <el-button v-if="row.status === 0 || row.status === 1" type="primary" link size="small" @click="openProcess(row)">处理</el-button>
          </template>
        </el-table-column>
      </el-table>
      <div v-else-if="loadError" class="load-error">
        <span>反馈列表加载失败</span>
        <el-button size="small" @click="loadData">重新加载</el-button>
      </div>
      <el-empty v-else description="没有符合条件的反馈" />
      <el-pagination v-if="total > limit" class="pagination" layout="total, prev, pager, next"
        :current-page="page" :page-size="limit" :total="total" @current-change="loadData" />
    </el-card>

    <el-dialog v-model="detailVisible" :title="'反馈 #' + (current?.id || '')" width="640px">
      <el-descriptions v-if="current" :column="2" border size="small">
        <el-descriptions-item label="状态">
          <el-tag :type="STATUS_TYPE[current.status] || 'info'" size="small">{{ STATUS_LABEL[current.status] || current.status }}</el-tag>
        </el-descriptions-item>
        <el-descriptions-item label="类型">{{ typeLabel(current.type) }}</el-descriptions-item>
        <el-descriptions-item label="会员">{{ current.member_nickname || '—' }}（#{{ current.member_id }}）</el-descriptions-item>
        <el-descriptions-item label="手机号">{{ current.member_mobile || '—' }}</el-descriptions-item>
        <el-descriptions-item label="订单号">{{ current.order_no || '—' }}</el-descriptions-item>
        <el-descriptions-item label="提交时间">{{ current.created_at || '—' }}</el-descriptions-item>
        <el-descriptions-item label="内容" :span="2"><div class="pre-wrap">{{ current.content }}</div></el-descriptions-item>
        <el-descriptions-item label="截图" :span="2">
          <div v-if="imagesOf(current).length" class="shots">
            <el-image v-for="(src, i) in imagesOf(current)" :key="i" :src="src" :preview-src-list="imagesOf(current)"
              fit="cover" class="shot" preview-teleported />
          </div>
          <template v-else>—</template>
        </el-descriptions-item>
        <el-descriptions-item label="回复" :span="2"><div class="pre-wrap">{{ current.reply || '—' }}</div></el-descriptions-item>
      </el-descriptions>
      <template #footer>
        <el-button @click="detailVisible = false">关闭</el-button>
        <el-button v-if="current && (current.status === 0 || current.status === 1)" type="primary" @click="openProcess(current)">处理</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="processVisible" :title="'处理反馈 #' + (current?.id || '')" width="520px" :close-on-click-modal="false">
      <el-form label-width="90px">
        <el-form-item label="处理结果">
          <el-radio-group v-model="form.status">
            <el-radio-button :value="1">处理中</el-radio-button>
            <el-radio-button :value="2">已解决</el-radio-button>
            <el-radio-button :value="3">已关闭</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="回复内容">
          <el-input v-model="form.reply" type="textarea" :rows="4" maxlength="500" show-word-limit
            placeholder="顾客会在自己的反馈记录里看到这段回复" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="processVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submitProcess">提交</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, reactive, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import api from '../../utils/api'

const STATUS_LABEL = { 0: '待处理', 1: '处理中', 2: '已解决', 3: '已关闭' }
const STATUS_TYPE = { 0: 'danger', 1: 'warning', 2: 'success', 3: 'info' }
// 前台「意见反馈」的内置类型；不在表里的键（早期数据）原样显示
const TYPE_LABEL = {
  bug: '问题反馈', feature: '功能建议', experience: '体验改进', other: '其他',
  goods: '商品问题', logistics: '物流问题', payment: '支付问题', service: '服务问题',
  quality: '质量问题', refund: '退款问题',
}

const list = ref([])
const loading = ref(false)
const loadError = ref(false)
const page = ref(1)
const limit = ref(20)
const total = ref(0)
const filter = reactive({ status: null, type: null, keyword: '' })

const detailVisible = ref(false)
const processVisible = ref(false)
const current = ref(null)
const form = reactive({ status: 1, reply: '' })
const saving = ref(false)

const typeLabel = (t) => TYPE_LABEL[t] || t || '—'
// images 列是 JSON 字符串数组（本站上传地址）；解析不了就当没有截图
const imagesOf = (row) => {
  try {
    const v = JSON.parse(row?.images || '[]')
    return Array.isArray(v) ? v.filter((s) => typeof s === 'string' && s) : []
  } catch (e) { return [] }
}

const loadData = async () => {
  loading.value = true
  loadError.value = false
  try {
    const res = await api.get('/complaint/list', { params: { page: page.value, limit: limit.value, ...filter } })
    list.value = res.data || []
    total.value = res.count || 0
  } catch (e) {
    // 原因由请求层提示；这里只把「没有数据」和「没加载出来」分开
    list.value = []
    total.value = 0
    loadError.value = true
  }
  loading.value = false
}

const handleSearch = () => {
  page.value = 1
  loadData()
}

const openDetail = (row) => {
  current.value = row
  detailVisible.value = true
}

const openProcess = (row) => {
  current.value = row
  form.status = row.status === 0 ? 1 : 2
  form.reply = row.reply || ''
  processVisible.value = true
}

// 补偿金额不在这里给：带补偿的请求接口整单拒绝，运营补发的唯一入口是钱包发放页
const submitProcess = async () => {
  if (!current.value) return
  if (form.status === 2 && !form.reply.trim()) {
    ElMessage.warning('请填写回复内容，顾客会在反馈记录里看到')
    return
  }
  saving.value = true
  try {
    await api.post('/complaint/process', { id: current.value.id, status: form.status, reply: form.reply.trim() })
    processVisible.value = false
    detailVisible.value = false
    ElMessage.success('已处理')
    await loadData()
  } catch (e) { /* 原因由请求层提示 */ }
  saving.value = false
}

onMounted(loadData)
</script>

<style scoped>
.complaint-manage { padding: 4px; }
.header-row { display: flex; align-items: center; gap: 10px; }
.header-row b { white-space: nowrap; }
.sub { color: var(--el-text-color-secondary); font-size: 12px; font-weight: normal; }
.refresh { margin-left: auto; }
.filter-bar { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
.muted { color: var(--el-text-color-secondary); font-size: 12px; }
.pre-wrap { white-space: pre-wrap; word-break: break-word; line-height: 1.6; }
.shots { display: flex; flex-wrap: wrap; gap: 8px; }
.shot { width: 96px; height: 96px; border-radius: 6px; cursor: zoom-in; }
.load-error { display: flex; align-items: center; justify-content: center; gap: 12px; padding: 40px 0; color: var(--el-text-color-secondary); }
.pagination { margin-top: 12px; display: flex; justify-content: flex-end; }
</style>
