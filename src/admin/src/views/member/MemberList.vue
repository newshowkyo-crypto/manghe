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
        <el-table-column label="Saldo de aperturas" width="140">
          <template #default="{ row }">{{ fmtMoney(row.balance_mx, row.currency_code) }}</template>
        </el-table-column>
        <el-table-column label="Saldo retirable" width="140">
          <template #default="{ row }">{{ fmtMoney(row.prize_cash, row.currency_code) }}</template>
        </el-table-column>
        <el-table-column prop="status" label="Status" width="80">
          <template #default="{ row }">
            <el-tag :type="row.status === 1 ? 'success' : 'danger'">
              {{ row.status === 1 ? 'Normal' : 'Disabled' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="created_at" label="RegisterTime" width="160" />
        <el-table-column label="Acciones" width="100" fixed="right">
          <template #default="{ row }">
            <el-button type="primary" link @click="openDetail(row)">Detalle</el-button>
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

    <el-dialog v-model="detailVisible" :title="'Miembro #' + (detail && detail.id)" width="720px">
      <template v-if="detail">
        <el-descriptions :column="3" border size="small">
          <el-descriptions-item label="Saldo de aperturas">{{ fmtMoney(detail.balance_mx, detail.currency_code) }}</el-descriptions-item>
          <el-descriptions-item label="Saldo retirable">{{ fmtMoney(detail.prize_cash, detail.currency_code) }}</el-descriptions-item>
          <el-descriptions-item label="Moneda">{{ detail.currency_code || 'MXN' }}</el-descriptions-item>
        </el-descriptions>
        <h4>Movimientos de billetera</h4>
        <el-table :data="detailLedger" size="small" border v-loading="detailLoading" max-height="300">
          <el-table-column prop="created_at" label="Fecha" width="160" />
          <el-table-column prop="source" label="Origen" width="110" />
          <el-table-column label="Dirección" width="90">
            <template #default="{ row }">{{ row.direction === 'credit' ? 'Abono' : 'Cargo' }}</template>
          </el-table-column>
          <el-table-column label="Monto" width="120">
            <template #default="{ row }">{{ (row.direction === 'credit' ? '+' : '−') + fmtMoney(row.amount_cents, detail.currency_code) }}</template>
          </el-table-column>
          <el-table-column label="Saldo tras movimiento" width="160">
            <template #default="{ row }">{{ fmtMoney(row.balance_after_cents, detail.currency_code) }}</template>
          </el-table-column>
        </el-table>
        <div style="margin-top:12px">
          <el-button size="small" @click="goPage('/mx/opens', detail.id)">Aperturas</el-button>
          <el-button size="small" @click="goPage('/mx/recycles', detail.id)">Reciclajes</el-button>
          <el-button size="small" @click="goPage('/mx/payments', detail.id)">Pagos</el-button>
        </div>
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
