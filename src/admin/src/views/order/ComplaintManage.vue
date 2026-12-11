<template>
  <div class="complaint-manage">
    <div class="page-header">
      <h2>投诉与售后</h2>
      <div class="header-actions">
        <el-button type="primary" @click="showConfig = true">投诉配置</el-button>
        <el-button @click="loadData">刷新</el-button>
      </div>
    </div>

    <!-- Filter -->
    <div class="filter-bar">
      <el-select v-model="filter.status" placeholder="状态" clearable style="width: 120px">
        <el-option label="Pending" :value="0" />
        <el-option label="ProcessingMedium" :value="1" />
        <el-option label="Resolved" :value="2" />
        <el-option label="Rejected" :value="3" />
      </el-select>
      <el-select v-model="filter.type" placeholder="Type" clearable style="width: 140px">
        <el-option label="ProductIssue" value="goods" />
        <el-option label="LogisticsIssue" value="logistics" />
        <el-option label="PaymentIssue" value="payment" />
        <el-option label="ServiceIssue" value="service" />
        <el-option label="Other" value="other" />
      </el-select>
      <el-input v-model="filter.keyword" placeholder="OrderNumber/User ID" clearable style="width: 200px" />
      <el-button type="primary" @click="loadData">搜索</el-button>
    </div>

    <!-- 列表 -->
    <el-table :data="list" v-loading="loading" border>
      <el-table-column prop="id" label="ID" width="60" />
      <el-table-column prop="order_no" label="OrderNumber" width="180" />
      <el-table-column prop="user_id" label="User ID" width="100" />
      <el-table-column prop="type" label="Type" width="100">
        <template #default="{ row }">
          <el-tag size="small">{{ typeLabel(row.type) }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="reason" label="ComplaintReason" min-width="200" show-overflow-tooltip />
      <el-table-column prop="status" label="状态" width="100">
        <template #default="{ row }">
          <el-tag :type="statusType(row.status)" size="small">{{ statusLabel(row.status) }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="created_at" label="Time" width="160" />
      <el-table-column label="Actions" width="180" fixed="right">
        <template #default="{ row }">
          <el-button size="small" @click="handleView(row)">查看</el-button>
          <el-button size="small" type="primary" @click="handleProcess(row)" v-if="row.status === 0">处理中</el-button>
          <el-button size="small" type="success" @click="handleResolve(row)" v-if="row.status === 1">解决</el-button>
        </template>
      </el-table-column>
    </el-table>

    <!-- 分 -->
    <el-pagination
      v-model:current-page="page"
      v-model:page-size="limit"
      :total="total"
      :page-sizes="[20, 50, 100]"
      layout="total, sizes, prev, pager, next"
      @change="loadData"
      style="margin-top: 16px"
    />

    <!-- Details弹窗 -->
    <el-dialog v-model="detailVisible" title="ComplaintDetails" width="600px">
      <div v-if="current" class="detail-body">
        <div class="detail-row"><span class="label">订单号：</span>{{ current.order_no }}</div>
        <div class="detail-row"><span class="label">用户 ID：</span>{{ current.user_id }}</div>
        <div class="detail-row"><span class="label">类型：</span>{{ typeLabel(current.type) }}</div>
        <div class="detail-row"><span class="label">原因：</span>{{ current.reason }}</div>
        <div class="detail-row"><span class="label">描述：</span>{{ current.description }}</div>
        <div class="detail-row"><span class="label">状态：</span>{{ statusLabel(current.status) }}</div>
        <div class="detail-row"><span class="label">时间：</span>{{ current.created_at }}</div>
        <div class="detail-row" v-if="current.reply">
          <span class="label">回复：</span>{{ current.reply }}
        </div>
      </div>
      <template #footer>
        <el-button @click="detailVisible = false">关闭</el-button>
        <el-button type="primary" @click="handleReply">回复</el-button>
      </template>
    </el-dialog>

    <!-- 处理弹窗 -->
    <el-dialog v-model="processVisible" title="ProcessingComplaint" width="500px">
      <el-form :model="processForm" label-width="80px">
        <el-form-item label="ProcessingResult">
          <el-select v-model="processForm.status" style="width: 100%">
            <el-option label="ProcessingMedium" :value="1" />
            <el-option label="Resolved" :value="2" />
            <el-option label="Rejected" :value="3" />
          </el-select>
        </el-form-item>
        <el-form-item label="ReplyContent">
          <el-input v-model="processForm.reply" type="textarea" :rows="4" placeholder="Enter ReplyContent" />
        </el-form-item>
        <el-form-item label="CompensationAmount" v-if="processForm.status === 2">
          <el-input-number v-model="processForm.compensation" :min="0" :precision="2" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="processVisible = false">取消</el-button>
        <el-button type="primary" @click="submitProcess">提交</el-button>
      </template>
    </el-dialog>

    <!-- Configuration弹窗 -->
    <el-dialog v-model="showConfig" title="ComplaintConfiguration" width="500px">
      <el-form label-width="120px">
        <el-form-item label="AutomaticRefundThreshold">
          <el-input-number v-model="config.autoRefundThreshold" :min="0" :precision="2" />
          <span class="tip">超过该金额需人工审核</span>
        </el-form-item>
        <el-form-item label="ResponseTime">
          <el-input-number v-model="config.responseHours" :min="1" />
          <span class="tip">小时</span>
        </el-form-item>
        <el-form-item label="AllowComplaintType">
          <el-checkbox-group v-model="config.allowedTypes">
            <el-checkbox label="goods">商品问题</el-checkbox>
            <el-checkbox label="logistics">物流问题</el-checkbox>
            <el-checkbox label="payment">支付问题</el-checkbox>
            <el-checkbox label="service">服务问题</el-checkbox>
            <el-checkbox label="other">其他</el-checkbox>
          </el-checkbox-group>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showConfig = false">取消</el-button>
        <el-button type="primary" @click="saveConfig">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, reactive, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import api from '../../utils/api'

const list = ref([])
const loading = ref(false)
const page = ref(1)
const limit = ref(20)
const total = ref(0)
const filter = reactive({ status: null, type: null, keyword: '' })

const detailVisible = ref(false)
const processVisible = ref(false)
const showConfig = ref(false)
const current = ref(null)
const processForm = reactive({ status: 1, reply: '', compensation: 0 })
const config = reactive({
  autoRefundThreshold: 100,
  responseHours: 24,
  allowedTypes: ['goods', 'logistics', 'payment', 'service', 'other'],
})

const typeLabel = (t) => {
  const map = { goods: 'ProductIssue', logistics: 'LogisticsIssue', payment: 'PaymentIssue', service: 'ServiceIssue', other: 'Other' }
  return map[t] || t
}
const statusLabel = (s) => {
  const map = { 0: 'Pending', 1: 'ProcessingMedium', 2: 'Resolved', 3: 'Rejected' }
  return map[s] || 'Unknown'
}
const statusType = (s) => {
  const map = { 0: 'danger', 1: 'warning', 2: 'success', 3: 'info' }
  return map[s] || 'info'
}

const loadData = async () => {
  loading.value = true
  try {
    const res = await api.get('/complaint/list', {
      params: { page: page.value, limit: limit.value, ...filter }
    })
    if (res.code === 0) {
      list.value = res.data || []
      total.value = res.count || 0
    }
  } catch (e) {
    ElMessage.error('LoadingFailed: ' + e.message)
  } finally {
    loading.value = false
  }
}

const handleView = (row) => {
  current.value = row
  detailVisible.value = true
}

const handleProcess = (row) => {
  current.value = row
  processForm.status = 1
  processForm.reply = ''
  processForm.compensation = 0
  processVisible.value = true
}

const handleResolve = (row) => {
  current.value = row
  processForm.status = 2
  processForm.reply = ''
  processForm.compensation = 0
  processVisible.value = true
}

const submitProcess = async () => {
  try {
    await api.post('/complaint/process', {
      id: current.value.id,
      ...processForm
    })
    ElMessage.success('ProcessingSuccess')
    processVisible.value = false
    loadData()
  } catch (e) {
    ElMessage.error('ProcessingFailed: ' + e.message)
    processVisible.value = false
  }
}

const handleReply = () => {
  ElMessage.info('ReplyDevelopmentMedium')
}

const saveConfig = async () => {
  try {
    // 加载投诉请输入理由列表并Save
    const res = await api.get('/complaint/config')
    const reasons = res.data || []
    await api.post('/complaint/config', { reasons })
    ElMessage.success('ConfigurationSaveSuccess')
    showConfig.value = false
  } catch (e) {
    ElMessage.error('SaveFailed: ' + e.message)
    showConfig.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.complaint-manage {
  padding: 20px;
}
.page-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
}
.page-header h2 {
  margin: 0;
  font-size: 20px;
}
.header-actions {
  display: flex;
  gap: 8px;
}
.filter-bar {
  display: flex;
  gap: 8px;
  margin-bottom: 16px;
  flex-wrap: wrap;
}
.detail-body {
  padding: 0 20px;
}
.detail-row {
  margin-bottom: 12px;
  line-height: 1.6;
}
.detail-row .label {
  display: inline-block;
  width: 80px;
  color: var(--el-text-color-secondary);
  font-weight: 600;
}
.tip {
  margin-left: 8px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
</style>
