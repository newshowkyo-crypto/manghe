<template>
  <div class="publish-blockers">
    <el-card class="table-card">
      <template #header>
        <div class="header-row">
          <b>上架检查台</b>
          <span class="sub">商品与盲盒缺任何上架条件都会显示「待处理」或「阻断」，不会自动上架</span>
          <el-button size="small" style="margin-left:auto" @click="load">刷新</el-button>
        </div>
      </template>

      <div v-if="summary" class="summary-row">
        <el-tag type="success">在售 {{ summary.on_sale }}</el-tag>
        <el-tag type="info">未上架 {{ summary.total - summary.on_sale }}</el-tag>
        <el-tag v-if="summary.pending" type="warning">待处理 {{ summary.pending }}</el-tag>
        <el-tag v-if="summary.blocked" type="danger">阻断 {{ summary.blocked }}</el-tag>
      </div>

      <el-table :data="boxes" v-loading="loading" border stripe max-height="640" :row-class-name="rowClass">
        <el-table-column prop="box_id" label="ID" width="70" />
        <el-table-column prop="name" label="盒子" min-width="160" show-overflow-tooltip />
        <el-table-column label="封面" width="80">
          <template #default="{ row }">
            <el-image v-if="row.cover" :src="row.cover" alt="" style="width: 48px; height: 48px" fit="cover" :preview-src-list="[row.cover]" preview-teleported />
            <el-tag v-else type="warning" size="small">缺封面</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="价格" width="100">
          <template #default="{ row }">{{ row.price_cents ? 'MX$ ' + (row.price_cents / 100).toFixed(2) : '—' }}</template>
        </el-table-column>
        <el-table-column label="槽位" width="90">
          <template #default="{ row }">{{ row.slots_active }} / {{ row.slots_total }}</template>
        </el-table-column>
        <el-table-column label="状态" width="110">
          <template #default="{ row }">
            <el-tag :type="stateTag(row.state)" size="small">{{ stateLabel(row.state) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="阻断原因（上架被拒绝）" min-width="240">
          <template #default="{ row }">
            <div v-for="b in row.blockers" :key="b.code" class="blocker-line"><el-tag type="danger" size="small">{{ b.code }}</el-tag> {{ blockerText(b) }}</div>
            <div v-for="p in row.pending" :key="p.code" class="blocker-line pending"><el-tag type="warning" size="small">{{ p.code }}</el-tag> {{ blockerText(p) }}（待处理）</div>
            <span v-if="!row.blockers.length && !row.pending.length" class="ok-line">✓ 条件齐备</span>
          </template>
        </el-table-column>
      </el-table>

      <el-empty v-if="!loading && boxes.length === 0" description="还没有任何盲盒——先在「盲盒列表」创建" />
    </el-card>
  </div>
</template>

<script setup>
// U12（LOOP-U）：缺图/远程 URL/坏 MIME/无引用素材/不可上架商品的阻断面板。
// 数据全部来自 GET /admin/catalog/blockers（只读盘点，与上架守卫同一套校验口径）。
import { ref, onMounted } from 'vue'
import api from '../../utils/api'

const boxes = ref([])
const summary = ref(null)
const loading = ref(false)

function stateTag(s) {
  return { on_sale: 'success', ready: 'success', pending: 'warning', blocked: 'danger' }[s] || 'info'
}
function stateLabel(s) {
  return { on_sale: '在售', ready: '可上架', pending: '待处理', blocked: '阻断' }[s] || s
}
function rowClass({ row }) {
  return row.state === 'blocked' ? 'row-blocked' : (row.state === 'pending' ? 'row-pending' : '')
}

// W03（LOOP-W）：V21/V23 起 API 只发 {code, count}（G-61 零中文——文案由前端拼），西语句仍走 adminMsgZh。
// 优先级：页面按 code 拼装（带数字参数）> adminMsgZh 整句映射 > 原样展示。
import { adminMsgZh } from '../../utils/admin-msg-zh'
function blockerText(item) {
  if (!item) return ''
  if (item.code === 'DEMO_MSRP_SOURCE' && item.count != null) {
    return `有 ${item.count} 个奖品使用演示估值来源（占位 URL）——生产前须替换真实溯源`
  }
  if (item.msg) return adminMsgZh(item.msg) || item.msg
  return item.msg || ''
}

async function load() {
  loading.value = true
  try {
    const r = await api.get('/catalog/blockers')
    boxes.value = r.data?.boxes || []
    summary.value = r.data?.summary || null
  } catch { boxes.value = []; summary.value = null }
  loading.value = false
}
onMounted(load)
</script>

<style scoped>
.publish-blockers { padding: 4px; }
.header-row { display: flex; align-items: center; gap: 10px; }
.sub { color: var(--el-text-color-secondary); font-size: 12px; font-weight: normal; }
.summary-row { display: flex; gap: 8px; margin-bottom: 12px; }
.blocker-line { font-size: 12px; margin: 2px 0; color: #606266; }
.blocker-line.pending { color: #8a5a19; }
.ok-line { color: var(--el-color-success); font-size: 12px; }
:deep(.row-blocked) { background: #fef0f0; }
:deep(.row-pending) { background: #fdf6ec; }
</style>
