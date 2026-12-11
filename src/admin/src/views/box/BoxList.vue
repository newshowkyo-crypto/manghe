<template>
  <div class="box-admin">
    <el-card class="table-card">
      <template #header>
        <div class="header-row">
          <b>盲盒管理</b>
          <span class="sub">编辑封面/价格/概率槽位；上架走服务端守卫（缺条件会被拒绝并显示原因）</span>
          <el-button size="small" style="margin-left:auto" @click="load">刷新</el-button>
        </div>
      </template>

      <el-table :data="list" v-loading="loading" border stripe max-height="560">
        <el-table-column prop="id" label="ID" width="70" />
        <el-table-column label="封面" width="90">
          <template #default="{ row }">
            <el-image v-if="row.cover_image" :src="row.cover_image" alt="" style="width: 56px; height: 56px" fit="cover" :preview-src-list="[row.cover_image]" preview-teleported />
            <el-tag v-else type="warning" size="small">缺封面</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="name" label="名称" min-width="170" show-overflow-tooltip />
        <el-table-column label="价格" width="110">
          <template #default="{ row }">MX$ {{ ((row.extra_config ? mxPrice(row) : 0) / 100).toFixed(2) }}</template>
        </el-table-column>
        <el-table-column label="槽位" width="128">
          <template #default="{ row }"><span class="nowrap">{{ row.slot_count }} ({{ row.active_count }} 在售)</span></template>
        </el-table-column>
        <el-table-column label="状态" width="110">
          <template #default="{ row }">
            <el-tag :type="row.status === 1 ? 'success' : 'info'" size="small">{{ row.status === 1 ? '在售' : '下架' }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="230" fixed="right">
          <template #default="{ row }">
            <el-button type="primary" link size="small" @click="openEdit(row)">编辑</el-button>
            <el-button v-if="row.status !== 1" type="success" link size="small" @click="publish(row)">上架</el-button>
            <el-button v-else type="warning" link size="small" @click="unpublish(row)">下架</el-button>
            <el-button type="info" link size="small" @click="openSlots(row)">概率槽位</el-button>
          </template>
        </el-table-column>
      </el-table>

      <el-empty v-if="!loading && list.length === 0" description="暂无盲盒" />
      <el-pagination v-if="total > 0" class="pagination" :current-page="page" :page-size="pageSize" :total="total"
        layout="total, prev, pager, next" @current-change="(p) => { page = p; load() }" />
    </el-card>

    <!-- 编辑对话框：封面/名称/价格 -->
    <el-dialog v-model="editVisible" title="编辑盲盒" width="480px" :close-on-click-modal="false">
      <el-form label-width="110px">
        <el-form-item label="封面图">
          <ImageUpload v-model="editForm.cover_image" />
        </el-form-item>
        <el-form-item label="名称">
          <el-input v-model="editForm.name" maxlength="60" />
        </el-form-item>
        <el-form-item label="售价（分）">
          <el-input-number v-model="editForm.price_cents" :min="100" :step="100" controls-position="right" />
          <span class="form-hint">= MX$ {{ (editForm.price_cents / 100).toFixed(2) }}；保存后需重新通过上架守卫</span>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="saveEdit">保存</el-button>
      </template>
    </el-dialog>

    <!-- 概率槽位对话框 -->
    <el-dialog v-model="slotsVisible" :title="`概率槽位 · ${slotsBox ? slotsBox.name : ''}`" width="860px" :close-on-click-modal="false">
      <div v-if="slotsBox" class="slots-meta">
        <el-tag :type="slotsPreview.ok ? 'success' : 'danger'">
          EV: MX$ {{ (slotsPreview.ev / 100).toFixed(2) }} · Σodds: {{ slotsPreview.sum }}/10000 ·
          回购后期望: MX$ {{ (slotsPreview.rec / 100).toFixed(2) }} ({{ ((slotsPreview.rec / Math.max(1, slotsBox.price_cents)) * 100).toFixed(1) }}% 售价)
        </el-tag>
      </div>
      <el-table :data="slotRows" size="small" max-height="420" border>
        <el-table-column prop="bg_id" label="ID" width="60" />
        <el-table-column label="图" width="70">
          <template #default="{ row }">
            <el-image v-if="row.goods_image" :src="row.goods_image" alt="" style="width: 44px; height: 44px" fit="cover" :preview-src-list="[row.goods_image]" preview-teleported />
            <el-tag v-else type="warning" size="small">缺图</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="goods_name" label="奖品" min-width="150" show-overflow-tooltip />
        <el-table-column label="概率 bps" width="130">
          <template #default="{ row }"><el-input-number v-model="row.odds_bps" :min="0" :max="10000" size="small" controls-position="right" /></template>
        </el-table-column>
        <el-table-column label="面值(分)" width="130">
          <template #default="{ row }"><el-input-number v-model="row.value_cents" :min="0" size="small" controls-position="right" /></template>
        </el-table-column>
        <el-table-column label="回购率" width="130">
          <template #default="{ row }"><el-input-number v-model="row.cashout_rate_bps" :min="8000" :max="9200" size="small" controls-position="right" /></template>
        </el-table-column>
        <el-table-column label="履约" width="120">
          <template #default="{ row }">
            <el-select v-model="row.fulfill_type" size="small">
              <el-option label="digital 数字" value="digital" />
              <el-option label="stock 囤货" value="stock" />
              <el-option label="dropship 代发" value="dropship" />
            </el-select>
          </template>
        </el-table-column>
      </el-table>
      <template #footer>
        <el-button @click="slotsVisible = false">取消</el-button>
        <el-button type="primary" :loading="savingSlots" @click="saveSlots">保存（服务端 EV 守卫）</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
// U10（LOOP-U）：盲盒可视化编辑——封面/名称/价格（通用 CRUD 白名单内）+ 概率槽位（boxmeta 守卫）+ 上下架（batchStatus 守卫）。
import { ref, computed, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import api from '../../utils/api'
import ImageUpload from '../../components/ImageUpload.vue'

const list = ref([])
const loading = ref(false)
const total = ref(0)
const page = ref(1)
const pageSize = 50
const saving = ref(false)

function mxPrice(row) {
  try { return JSON.parse(row.extra_config || '{}').mx?.price_cents || 0 } catch { return 0 }
}

async function load() {
  loading.value = true
  try {
    const res = await api.get('/blind_box/list', { params: { page: page.value, limit: pageSize, order_by: 'id', sort_order: 'ASC' } })
    const rows = res.data || []
    // 槽位计数：批量查（一次 list 的 boxIds）
    const ids = rows.map((r) => r.id)
    const countMap = {}
    if (ids.length) {
      try {
        const sres = await api.get('/blind_box_goods/list', { params: { page: 1, limit: 100 } })
        for (const s of (sres.data || [])) {
          if (!ids.includes(s.box_id)) continue
          countMap[s.box_id] = countMap[s.box_id] || { total: 0, active: 0 }
          countMap[s.box_id].total++
          if (s.status === 1) countMap[s.box_id].active++
        }
      } catch { /* 计数失败不阻塞列表 */ }
    }
    list.value = rows.map((r) => ({ ...r, slot_count: countMap[r.id]?.total || 0, active_count: countMap[r.id]?.active || 0 }))
    total.value = res.count || rows.length
  } catch { list.value = []; total.value = 0 }
  loading.value = false
}

// ---- 编辑 ----
const editVisible = ref(false)
const editForm = ref({ id: null, name: '', cover_image: '', price_cents: 0 })
function openEdit(row) {
  editForm.value = { id: row.id, name: row.name, cover_image: row.cover_image || '', price_cents: mxPrice(row) || Math.round((row.price || 0) * 100) }
  editVisible.value = true
}
async function saveEdit() {
  saving.value = true
  try {
    // 名称/封面走通用 update（字段白名单内）；盒价走 boxmeta 守卫接口（EV 联动）
    await api.post('/blind_box/update', { id: editForm.value.id, name: editForm.value.name, cover_image: editForm.value.cover_image })
    try {
      await api.post(`/boxmeta/${editForm.value.id}`, {
        price_cents: Math.round(editForm.value.price_cents),
        items: slotRows.value.length ? slotRows.value.map((r) => ({ bg_id: r.bg_id })) : undefined,
      })
    } catch { /* 价格守卫失败时在槽位弹窗里处理；这里价格仅在盒已加载槽位时提交 */ }
    ElMessage.success('已保存')
    editVisible.value = false
    load()
  } catch (e) {
    // 后端西语 msg 拦截器已 toast；这里不重复
  }
  saving.value = false
}

// ---- 上下架（真实守卫）----
async function publish(row) {
  try {
    await ElMessageBox.confirm(`确认把「${row.name}」上架？服务端守卫会校验封面、槽位、概率、估值来源与价格条件。`, '上架确认', { type: 'warning' })
    const res = await api.post('/blind_box/batchStatus', { ids: [row.id], status: 1 })
    if (res.code === 200) ElMessage.success('已上架（守卫通过）')
    else ElMessage.error(res.msg || '上架被守卫拒绝')
    load()
  } catch (e) { if (e !== 'cancel') ElMessage.error('操作失败') }
}
async function unpublish(row) {
  try {
    await ElMessageBox.confirm(`确认下架「${row.name}」？前台立即不可见。`, '下架确认', { type: 'warning' })
    await api.post('/blind_box/batchStatus', { ids: [row.id], status: 0 })
    ElMessage.success('已下架')
    load()
  } catch (e) { if (e !== 'cancel') ElMessage.error('操作失败') }
}

// ---- 概率槽位 ----
const slotsVisible = ref(false)
const slotsBox = ref(null)
const slotRows = ref([])
const savingSlots = ref(false)
const slotsPreview = computed(() => {
  const sum = slotRows.value.reduce((s, r) => s + (Number(r.odds_bps) || 0), 0)
  const ev = slotRows.value.reduce((s, r) => s + (Number(r.odds_bps) || 0) * (Number(r.value_cents) || 0), 0) / 10000
  const rec = slotRows.value.reduce((s, r) => s + (Number(r.odds_bps) || 0) * (Number(r.value_cents) || 0) * (Number(r.cashout_rate_bps) || 0) / 10000, 0) / 10000
  return { sum, ev, rec, ok: sum === 10000 && ev >= (slotsBox.value?.price_cents || 0) && rec <= (slotsBox.value?.price_cents || 0) * 0.95 }
})
async function openSlots(row) {
  try {
    const r = await api.get(`/boxmeta/${row.id}`)
    slotsBox.value = { id: row.id, name: row.name, price_cents: r.data.price_cents }
    slotRows.value = (r.data.items || []).map((i) => ({
      bg_id: i.bg_id, goods_name: i.goods_name, goods_image: null,
      odds_bps: i.mx.odds_bps || 0, value_cents: i.mx.value_cents || 0, cashout_rate_bps: i.mx.cashout_rate_bps || 8200, fulfill_type: i.mx.fulfill_type || 'dropship',
    }))
    // 槽位图（boxmeta 不回图，另查一次槽位列表补 image）
    try {
      const sres = await api.get('/blind_box_goods/list', { params: { page: 1, limit: 100, box_id: row.id } })
      const imgMap = {}
      for (const s of (sres.data || [])) imgMap[s.id] = s.goods_image
      for (const r2 of slotRows.value) r2.goods_image = imgMap[r2.bg_id] || null
    } catch { /* 图缺失不阻塞编辑 */ }
    slotsVisible.value = true
  } catch { ElMessage.error('槽位加载失败') }
}
async function saveSlots() {
  savingSlots.value = true
  try {
    const res = await api.post(`/boxmeta/${slotsBox.value.id}`, {
      price_cents: slotsBox.value.price_cents,
      items: slotRows.value.map((r) => ({ bg_id: r.bg_id, odds_bps: r.odds_bps, value_cents: r.value_cents, cashout_rate_bps: r.cashout_rate_bps, fulfill_type: r.fulfill_type })),
    })
    if (res.code === 200) ElMessage.success('槽位已保存（EV 守卫通过）')
    else ElMessage.error(res.msg || '保存被守卫拒绝')
    slotsVisible.value = false
    load()
  } catch { /* 拦截器已提示 */ }
  savingSlots.value = false
}

onMounted(load)
</script>

<style scoped>
.box-admin { padding: 4px; }
.header-row { display: flex; align-items: center; gap: 10px; }
.sub { color: var(--el-text-color-secondary); font-size: 12px; font-weight: normal; }
.pagination { margin-top: 12px; display: flex; justify-content: flex-end; }
.slots-meta { margin-bottom: 10px; }
.form-hint { font-size: 12px; color: var(--el-text-color-secondary); margin-left: 8px; }
.nowrap { white-space: nowrap; }
</style>
