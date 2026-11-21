<template>
  <div>
    <el-card>
      <template #header>
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span>Withdrawal List</span>
          <el-button type="primary" @click="loadList">Refresh</el-button>
        </div>
      </template>
      <el-alert v-if="error" title="LoadingFailed，PleaseRefreshRetry" type="error" :closable="false" />
      <el-table :data="list" border v-loading="loading">
        <el-table-column prop="id" label="ID" width="60" />
        <el-table-column prop="member_id" label="User ID" width="80" />
        <el-table-column prop="amount" label="Amount" width="100">
          <template #default="{ row }">{{ formatMoney(row) }}</template>
        </el-table-column>
        <el-table-column prop="money_type" label="Type" width="100" />
        <el-table-column prop="status" label="Status" width="80">
          <template #default="{ row }">
            <el-tag :type="row.status === 0 ? 'warning' : row.status === 1 ? 'success' : 'danger'">
              {{ ({0:'Pending',1:'Paid',2:'Rejected',3:'Approved，Pending External Payment'})[row.status] || 'StatusPending Verification' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="applied_at" label="ApplicationPleaseTime" width="160" />
        <el-table-column v-if="canReview" label="Review" min-width="200"><template #default="{row}"><template v-if="row.status===0 && row.amount_unit==='minor'"><el-button size="small" @click="review(row,'approve')">ReviewApproved</el-button><el-button size="small" type="danger" @click="review(row,'reject')">Reject and Return</el-button></template></template></el-table-column>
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
import {ElMessageBox,ElMessage} from 'element-plus'

const list = ref([])
const loading = ref(false)
const canReview=ref(false),error=ref(false)
const total = ref(0)
const page = ref(1)
const pageSize = 20

const formatMoney = (row) => {
  if(row.amount_unit!=='minor' || !Number.isSafeInteger(row.amount) || !row.currency)return 'HistoricalAmountPending Verification'
  const decimals=new Intl.NumberFormat('en',{style:'currency',currency:row.currency}).resolvedOptions().maximumFractionDigits
  return new Intl.NumberFormat(undefined,{style:'currency',currency:row.currency}).format(row.amount/10**decimals)
}
const review=async(row,decision)=>{try{const {value}=await ElMessageBox.prompt(decision==='approve'?'Review approved but still pending External Payment, will not be marked as Paid. Please fill in Remark.':'Rejected will return FreezeBalance. Please fill in Reason.','Withdrawal Review',{inputValidator:value=>!!value?.trim() || 'Please fill in Remark'});await api.post('/withdrawal/review',{id:row.id,decision,note:value});ElMessage.success('Review Saved');await loadList()}catch(error){if(error!=='cancel' && error!=='close')ElMessage.error('Review not completed, please check and retry')}}

const loadList = async () => {
  loading.value = true
  error.value=false
  try {
    const res = await api.get('/withdrawal/records', {
      params: { page: page.value, limit: pageSize },
    })
    if (res.code === 0) {
      list.value = res.data || []
      total.value = res.count || 0
    }
  } catch (e) {
    error.value=true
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
  api.get('/withdrawal/review_capability').then(res=>{canReview.value=!!res.data?.can_review}).catch(()=>{canReview.value=false})
})
</script>
