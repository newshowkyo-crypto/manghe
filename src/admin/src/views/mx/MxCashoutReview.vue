<template>
  <section class="review">
    <h2>提现审核</h2>
    <label>审核状态
      <select v-model="status" @change="load">
        <option v-for="(label, code) in statusLabels" :key="code" :value="code">{{ label }}</option>
      </select>
    </label>
    <div class="queue" tabindex="0" role="region" aria-label="提现审核列表">
      <table>
        <thead><tr><th>ID</th><th>状态</th><th>渠道方</th><th>CLABE</th><th>操作</th></tr></thead>
        <tbody>
          <tr v-for="row in rows" :key="row.cashout_id">
            <td data-label="ID">{{ row.cashout_id }}</td>
            <td data-label="状态">{{ statusLabels[row.status] || row.status }}<span v-if="row.view_state && row.view_state !== row.status" class="pv">({{ row.view_state }})</span></td>
            <td data-label="渠道方"><span v-if="row.provider_status">{{ row.provider_status }}</span><span v-else class="muted">—</span></td>
            <td data-label="CLABE" class="mono">{{ row.clabe_masked }}</td>
            <td>
              <button v-if="row.status==='review'" @click="act(row,'approved')">批准</button>
              <button v-if="row.status==='review'" class="reject" @click="act(row,'rejected')">驳回</button>
              <button v-if="row.status==='approved' && row.provider_status!=='processing'" @click="act(row,'paid')">标记已打款</button>
              <button v-if="row.can_retry" class="retry" @click="retry(row)">重试打款</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
<script setup>
import { ref, onMounted } from 'vue'
import api from '../../utils/api'

const statusLabels = { review: '待审核', approved: '已批准', paid: '已打款', rejected: '已驳回' }
const status=ref('review'); const rows=ref([]); async function load(){ const r=await api.get('/cashout/queue',{params:{status:status.value}}); rows.value=r.data?.items||[] } async function act(row, action){ const note=action==='rejected'?window.prompt('请输入理由'):''; if(action==='rejected'&&!note)return; await api.post(`/cashout/${row.cashout_id}/${action}`,{note}); await load() } async function retry(row){ if(!window.confirm('确认重试 '+row.cashout_id+'?'))return; try{ await api.post(`/cashout/${row.cashout_id}/retry`,{}); }catch(e){ window.alert(e?.response?.data?.msg||'重试失败'); } await load() } onMounted(load)</script>
<style scoped>
label, table { font-size: 14px; color: var(--el-text-color-regular); }
select, button { background: white; border: 1px solid var(--el-border-color); border-radius: 6px; padding: 8px 12px; font: inherit; color: inherit; cursor: pointer; }
select { margin-inline-start: 8px; min-width: 128px; }
.queue { overflow-x: auto; margin-top: 16px; }
table { width: 100%; border-collapse: collapse; }
th { background: var(--el-fill-color-light); }
td, th { padding: 12px; text-align: left; border-bottom: 1px solid var(--el-border-color-lighter); white-space: nowrap; }
button { margin: 2px 6px 2px 0; color: var(--el-text-link); }
button:hover { background: var(--el-fill-color-light); border-color: currentColor; }
.reject { color: var(--el-color-danger); }
.retry, .pv { color: var(--el-color-warning); }
.pv { margin-left: 4px; }
.muted { color: var(--el-text-color-secondary); }
.mono { font-family: monospace; }
@media (max-width: 640px) {
  .queue table, .queue tbody, .queue tr, .queue td { display: block; }
  .queue thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .queue tr { border: 1px solid var(--el-border-color-lighter); padding: 12px; border-radius: 8px; margin-bottom: 12px; }
  .queue td { padding: 6px 0; white-space: normal; overflow-wrap: anywhere; border: 0; }
  .queue td[data-label] { text-align: right; }
  .queue td::before { content: attr(data-label); float: left; margin-right: 12px; color: var(--el-text-color-secondary); }
  .queue td:last-child { display: flex; flex-wrap: wrap; gap: 8px; padding-bottom: 0; }
  .queue button { flex: 1; min-height: 44px; margin: 0; }
}
</style>
