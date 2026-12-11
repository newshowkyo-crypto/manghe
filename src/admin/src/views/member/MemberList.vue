<template>
  <div>
    <el-card>
      <template #header>
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span>客户列表</span>
          <el-input v-model="search" placeholder="搜索手机号" style="width:200px" @keyup.enter="handleSearch" />
        </div>
      </template>
      <el-table :data="list" border v-loading="loading">
        <el-table-column prop="id" label="ID" width="60" />
        <el-table-column prop="mobile" label="手机号" width="130" />
        <el-table-column prop="nickname" label="昵称" />
        <el-table-column label="开盒余额" width="140">
          <template #default="{ row }">{{ fmtMoney(row.balance_mx, row.currency_code) }}</template>
        </el-table-column>
        <el-table-column label="可提余额" width="140">
          <template #default="{ row }">{{ fmtMoney(row.prize_cash, row.currency_code) }}</template>
        </el-table-column>
        <el-table-column prop="status" label="状态" width="80">
          <template #default="{ row }">
            <el-tag :type="row.status === 1 ? 'success' : 'danger'">
              {{ row.status === 1 ? '正常' : '禁用' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="created_at" label="注册时间" width="160" />
        <el-table-column label="操作" width="150" fixed="right">
          <template #default="{ row }">
            <el-button type="primary" link @click="openDetail(row)">详情</el-button>
            <el-button :type="row.status === 1 ? 'danger' : 'success'" link @click="toggleStatus(row)">{{ row.status === 1 ? '停用' : '启用' }}</el-button>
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

    <el-dialog v-model="detailVisible" :title="'会员 #' + (detail && detail.id)" width="720px">
      <template v-if="detail">
        <el-descriptions :column="3" border size="small">
          <el-descriptions-item label="开盒余额">{{ fmtMoney(detail.balance_mx, detail.currency_code) }}</el-descriptions-item>
          <el-descriptions-item label="可提余额">{{ fmtMoney(detail.prize_cash, detail.currency_code) }}</el-descriptions-item>
          <el-descriptions-item label="币种">{{ detail.currency_code || 'MXN' }}</el-descriptions-item>
        </el-descriptions>
        <h4>钱包流水</h4>
        <el-table :data="detailLedger" size="small" border v-loading="detailLoading" max-height="300">
          <el-table-column prop="created_at" label="时间" width="160" />
          <el-table-column prop="source" label="来源" width="110" />
          <el-table-column label="方向" width="90">
            <template #default="{ row }">{{ row.direction === 'credit' ? '入账' : '支出' }}</template>
          </el-table-column>
          <el-table-column label="金额" width="120">
            <template #default="{ row }">{{ (row.direction === 'credit' ? '+' : '−') + fmtMoney(row.amount_cents, detail.currency_code) }}</template>
          </el-table-column>
          <el-table-column label="变动后余额" width="160">
            <template #default="{ row }">{{ fmtMoney(row.balance_after_cents, detail.currency_code) }}</template>
          </el-table-column>
        </el-table>
        <div style="margin-top:12px">
          <el-button size="small" @click="goPage('/mx/opens', detail.id)">开盒</el-button>
          <el-button size="small" @click="goPage('/mx/recycles', detail.id)">回购记录</el-button>
          <el-button size="small" @click="goPage('/mx/payments', detail.id)">支付记录</el-button>
        </div>
      </template>
    </el-dialog>

    <el-dialog v-model="statusVisible" :title="statusTarget && statusTarget.status === 1 ? '停用账号' : '启用账号'" width="420px">
      <p v-if="statusTarget" style="line-height: 1.7">
        {{ statusTarget.status === 1
          ? `确定停用会员 #${statusTarget.id}（${statusTarget.nickname || statusTarget.mobile}）？停用后对方立即无法登录和下单。`
          : `确定恢复会员 #${statusTarget.id}（${statusTarget.nickname || statusTarget.mobile}）的正常使用？` }}
      </p>
      <template #footer>
        <el-button @click="statusVisible = false">取消</el-button>
        <el-button :type="statusTarget && statusTarget.status === 1 ? 'danger' : 'primary'" :loading="statusSaving" @click="confirmStatus">
          {{ statusTarget && statusTarget.status === 1 ? '停用' : '启用' }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>
<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import api from '../../utils/api'

const router = useRouter()
const list = ref([])
const search = ref('')
const loading = ref(false)
const total = ref(0)
const page = ref(1)
const pageSize = 20
const detailVisible = ref(false)
const detail = ref(null)
const detailLedger = ref([])
const detailLoading = ref(false)

// 金额按会员币种的主单位显示（G-01/G-03：不再展示旧余额，不写死货币符号）
const fmtMoney = (cents, currency) => {
  if (cents == null || cents === undefined) return '—'
  return (currency || 'MXN') + ' ' + (Number(cents) / 100).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

const openDetail = async (row) => {
  detail.value = row
  detailVisible.value = true
  detailLoading.value = true
  try {
    const res = await api.get('/wallet_ledger/list', { params: { member_id: row.id, page: 1, limit: 20 } })
    detailLedger.value = (res.data && res.data.list) || []
  } catch (e) {
    detailLedger.value = []
  } finally {
    detailLoading.value = false
  }
}

const goPage = (path, memberId) => {
  detailVisible.value = false
  router.push({ path, query: { member_id: memberId } })
}

// 停用 / 启用只改状态列：停用后对方立即无法登录和下单（接口按状态拒绝）；资金列只能走专用接口，这里碰不到
const statusVisible = ref(false)
const statusTarget = ref(null)
const statusSaving = ref(false)

const toggleStatus = (row) => {
  statusTarget.value = row
  statusVisible.value = true
}

const confirmStatus = async () => {
  const row = statusTarget.value
  if (!row) return
  statusSaving.value = true
  try {
    await api.post('/member/update', { id: row.id, status: row.status === 1 ? 0 : 1 })
    statusVisible.value = false
    await loadList()
  } catch (e) { /* 原因由请求层提示 */ }
  statusSaving.value = false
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
