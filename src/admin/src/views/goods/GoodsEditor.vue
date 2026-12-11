<template>
  <div class="goods-editor">
    <el-card class="table-card">
      <template #header>
        <div class="header-row">
          <b>奖品库管理</b>
          <span class="sub">封面/名称/等级/估值/来源/库存/多语言文案；估值来源缺失的奖品不可进入在售盒子</span>
          <el-input v-model="search" placeholder="按名称搜索" clearable style="width: 180px; margin-left: auto" @input="debouncedLoad" />
          <el-select v-model="segment" style="width: 150px" @change="load">
            <el-option label="全部奖品" value="all" />
            <el-option label="导入目录（20000+）" value="imported" />
            <el-option label="种子奖品（10000+）" value="seed" />
            <el-option label="缺估值来源" value="nosrc" />
          </el-select>
          <el-button size="small" @click="load">刷新</el-button>
        </div>
      </template>

      <el-table :data="list" v-loading="loading" border stripe max-height="600">
        <el-table-column prop="id" label="ID" width="80" />
        <el-table-column label="封面" width="90">
          <template #default="{ row }">
            <el-image v-if="row.cover_image || row.cover" :src="row.cover_image || row.cover" alt="" style="width: 52px; height: 52px" fit="cover" :preview-src-list="[row.cover_image || row.cover]" preview-teleported />
            <el-tag v-else type="warning" size="small">缺封面</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="name" label="名称" min-width="170" show-overflow-tooltip />
        <el-table-column label="估值 MX$" width="100">
          <template #default="{ row }">{{ row.msrp_mx != null ? (row.msrp_mx / 100).toFixed(2) : '—' }}</template>
        </el-table-column>
        <el-table-column label="估值来源" width="130">
          <template #default="{ row }">
            <el-tag v-if="row.msrp_source === 'nominal'" size="small" type="info">面值即估值</el-tag>
            <el-tag v-else-if="row.msrp_source" size="small" type="success"><a :href="row.msrp_source" target="_blank" rel="noopener">溯源链接</a></el-tag>
            <el-tag v-else size="small" type="danger">缺来源</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="库存" width="80">
          <template #default="{ row }">{{ row.stock_qty == null ? '—' : row.stock_qty }}</template>
        </el-table-column>
        <el-table-column label="状态" width="80">
          <template #default="{ row }">
            <el-tag :type="row.status === 1 ? 'success' : 'info'" size="small">{{ row.status === 1 ? '启用' : '停用' }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="110" fixed="right">
          <template #default="{ row }">
            <el-button type="primary" link size="small" @click="openEdit(row)">编辑</el-button>
          </template>
        </el-table-column>
      </el-table>

      <el-empty v-if="!loading && list.length === 0" description="没有符合条件的奖品" />
      <el-pagination v-if="total > 0" class="pagination" :current-page="page" :page-size="pageSize" :total="total"
        layout="total, prev, pager, next" @current-change="(p) => { page = p; load() }" />
    </el-card>

    <el-dialog v-model="editVisible" title="编辑奖品" width="560px" :close-on-click-modal="false">
      <el-form label-width="130px">
        <el-form-item label="封面图">
          <ImageUpload v-model="editForm.cover_image" />
        </el-form-item>
        <el-form-item label="名称（西语）">
          <el-input v-model="editForm.name" maxlength="120" />
        </el-form-item>
        <el-form-item label="名称（英语）">
          <el-input v-model="editForm.name_en" maxlength="120" placeholder="可选" />
        </el-form-item>
        <el-form-item label="估值（分 MXN）">
          <el-input-number v-model="editForm.msrp_mx" :min="0" :step="100" controls-position="right" />
          <span class="form-hint">= MX$ {{ (editForm.msrp_mx / 100).toFixed(2) }}；保存会同步引用它的在售槽位面值</span>
        </el-form-item>
        <el-form-item label="估值来源">
          <el-input v-model="editForm.msrp_source" placeholder="https://… 溯源链接，或面值类填 nominal" clearable />
        </el-form-item>
        <el-form-item label="库存">
          <el-input-number v-model="editForm.stock_qty" :min="0" :step="10" controls-position="right" />
        </el-form-item>
        <el-form-item label="重量/尺寸">
          <div class="dim-row">
            <el-input-number v-model="editForm.weight_kg" :min="0.1" :step="0.5" controls-position="right" /> kg
            <el-input-number v-model="editForm.length_cm" :min="1" controls-position="right" /> ×
            <el-input-number v-model="editForm.width_cm" :min="1" controls-position="right" /> ×
            <el-input-number v-model="editForm.height_cm" :min="1" controls-position="right" /> cm
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="saveEdit">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
// U09（LOOP-U）：奖品可视化编辑——封面/名称(西英)/估值/来源/库存/尺寸。
// 估值与来源走 /admin/goods/msrp 专用接口（同事务同步槽位面值——打款基数与公示价一致，G-14）。
import { ref, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import api from '../../utils/api'
import ImageUpload from '../../components/ImageUpload.vue'

const list = ref([])
const loading = ref(false)
const total = ref(0)
const page = ref(1)
const pageSize = 50
const search = ref('')
const segment = ref('all')
const saving = ref(false)

async function load() {
  loading.value = true
  try {
    const params = { page: page.value, limit: pageSize, order_by: 'id', sort_order: 'ASC' }
    if (search.value) params.name = search.value
    if (segment.value === 'imported') params.id_min = 20000
    if (segment.value === 'seed') params.id_min = 10000, params.id_max = 19999
    const res = await api.get('/goods/list', { params })
    let rows = res.data || []
    if (segment.value === 'nosrc') rows = rows.filter((r) => !r.msrp_source)
    list.value = rows
    total.value = res.count || rows.length
  } catch { list.value = []; total.value = 0 }
  loading.value = false
}
let timer = null
function debouncedLoad() { clearTimeout(timer); timer = setTimeout(load, 300) }

const editVisible = ref(false)
const editForm = ref({})
function openEdit(row) {
  editForm.value = {
    id: row.id, name: row.name, name_en: row.name_en || '', cover_image: row.cover_image || row.cover || '',
    msrp_mx: row.msrp_mx ?? 0, msrp_source: row.msrp_source || '', stock_qty: row.stock_qty ?? 0,
    weight_kg: row.weight_kg || 1, length_cm: row.length_cm || 10, width_cm: row.width_cm || 10, height_cm: row.height_cm || 10,
  }
  editVisible.value = true
}
async function saveEdit() {
  saving.value = true
  try {
    // 估值/来源走专用接口（同事务同步槽位面值）
    await api.post('/goods/msrp', { id: editForm.value.id, msrp_mx: Math.round(editForm.value.msrp_mx), msrp_source: editForm.value.msrp_source })
    // 其余字段走通用 update（白名单内）
    await api.post('/goods/update', {
      id: editForm.value.id, name: editForm.value.name, name_en: editForm.value.name_en,
      cover_image: editForm.value.cover_image, stock_qty: editForm.value.stock_qty,
      weight_kg: editForm.value.weight_kg, length_cm: editForm.value.length_cm, width_cm: editForm.value.width_cm, height_cm: editForm.value.height_cm,
    })
    ElMessage.success('已保存')
    editVisible.value = false
    load()
  } catch { /* 拦截器已提示 */ }
  saving.value = false
}

onMounted(load)
</script>

<style scoped>
.goods-editor { padding: 4px; }
.header-row { display: flex; align-items: center; gap: 10px; }
.sub { color: var(--el-text-color-secondary); font-size: 12px; font-weight: normal; }
.pagination { margin-top: 12px; display: flex; justify-content: flex-end; }
.form-hint { font-size: 12px; color: var(--el-text-color-secondary); margin-left: 8px; }
.dim-row { display: flex; align-items: center; gap: 4px; }
</style>
