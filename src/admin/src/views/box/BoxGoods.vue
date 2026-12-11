<template>
  <div class="slot-admin">
    <el-card class="table-card">
      <template #header>
        <div class="header-row">
          <b>奖品槽位管理</b>
          <span class="sub">编辑奖品图/等级/库存/概率；改坏概率会被服务端 EV 守卫拒绝</span>
          <el-input v-model="filterBox" placeholder="按盒 ID 过滤" clearable style="width: 140px; margin-left: auto" @input="debouncedLoad" />
          <el-button size="small" @click="load">刷新</el-button>
        </div>
      </template>

      <el-table :data="list" v-loading="loading" border stripe max-height="600">
        <el-table-column prop="id" label="ID" width="70" />
        <el-table-column prop="box_id" label="盒 ID" width="80" />
        <el-table-column label="奖品图" width="90">
          <template #default="{ row }">
            <el-image v-if="row.goods_image" :src="row.goods_image" alt="" style="width: 52px; height: 52px" fit="cover" :preview-src-list="[row.goods_image]" preview-teleported />
            <el-tag v-else type="warning" size="small">缺图</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="goods_name" label="奖品名" min-width="170" show-overflow-tooltip />
        <el-table-column prop="goods_level" label="等级" width="80" />
        <el-table-column label="面值" width="130">
          <template #default="{ row }"><span class="nowrap">MX$ {{ (slotValue(row) / 100).toFixed(2) }}</span></template>
        </el-table-column>
        <el-table-column label="概率" width="90">
          <template #default="{ row }">{{ slotOdds(row) }} bps</template>
        </el-table-column>
        <el-table-column label="库存" width="90">
          <template #default="{ row }">{{ row.stock == null ? '∞' : row.stock }}</template>
        </el-table-column>
        <el-table-column label="状态" width="90">
          <template #default="{ row }">
            <el-tag :type="row.status === 1 ? 'success' : 'info'" size="small">{{ row.status === 1 ? '在售' : '停售' }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="110" fixed="right">
          <template #default="{ row }">
            <el-button type="primary" link size="small" @click="openEdit(row)">编辑</el-button>
          </template>
        </el-table-column>
      </el-table>

      <el-empty v-if="!loading && list.length === 0" description="暂无槽位" />
      <el-pagination v-if="total > 0" class="pagination" :current-page="page" :page-size="pageSize" :total="total"
        layout="total, prev, pager, next" @current-change="(p) => { page = p; load() }" />
    </el-card>

    <el-dialog v-model="editVisible" title="编辑奖品槽位" width="520px" :close-on-click-modal="false">
      <el-form label-width="120px">
        <el-form-item label="奖品图">
          <ImageUpload v-model="editForm.goods_image" />
        </el-form-item>
        <el-form-item label="奖品名">
          <el-input v-model="editForm.goods_name" maxlength="80" />
        </el-form-item>
        <el-form-item label="等级">
          <el-select v-model="editForm.goods_level" style="width: 160px">
            <el-option v-for="lv in ['S', 'A', 'B', 'C', 'D']" :key="lv" :label="lv" :value="lv" />
          </el-select>
        </el-form-item>
        <el-form-item label="库存（-1 无限）">
          <el-input-number v-model="editForm.stock" :min="-1" :step="10" controls-position="right" />
        </el-form-item>
        <el-form-item label="在售">
          <el-switch v-model="editForm.statusOn" active-text="在售" inactive-text="停售" />
          <span class="form-hint">改后请回到「盲盒管理」重新走一次上架守卫</span>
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
// U09 部分（槽位侧）：奖品图/名称/等级/库存/在售状态可视化编辑——字段全部在 admin-crud 白名单内；
// 保存后提示重新走上架守卫（槽位改动影响 EV，守卫在盲盒上架/保存时强制）。
import { ref, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import api from '../../utils/api'
import ImageUpload from '../../components/ImageUpload.vue'

const list = ref([])
const loading = ref(false)
const total = ref(0)
const page = ref(1)
const pageSize = 50
const filterBox = ref('')
const saving = ref(false)

function slotValue(row) {
  try { return JSON.parse(row.mx_meta || '{}').value_cents || 0 } catch { return 0 }
}
function slotOdds(row) {
  try { return JSON.parse(row.mx_meta || '{}').odds_bps || 0 } catch { return 0 }
}

async function load() {
  loading.value = true
  try {
    const params = { page: page.value, limit: pageSize, order_by: 'id', sort_order: 'ASC' }
    if (filterBox.value) params.box_id = Number(filterBox.value) || -1
    const res = await api.get('/blind_box_goods/list', { params })
    list.value = res.data || []
    total.value = res.count || list.value.length
  } catch { list.value = []; total.value = 0 }
  loading.value = false
}
let timer = null
function debouncedLoad() { clearTimeout(timer); timer = setTimeout(load, 300) }

const editVisible = ref(false)
const editForm = ref({ id: null, goods_name: '', goods_image: '', goods_level: 'A', stock: -1, statusOn: true })
function openEdit(row) {
  editForm.value = {
    id: row.id, goods_name: row.goods_name, goods_image: row.goods_image || '',
    goods_level: row.goods_level || 'A', stock: row.stock == null ? -1 : row.stock, statusOn: row.status === 1,
  }
  editVisible.value = true
}
async function saveEdit() {
  saving.value = true
  try {
    await api.post('/blind_box_goods/update', {
      id: editForm.value.id,
      goods_name: editForm.value.goods_name,
      goods_image: editForm.value.goods_image,
      goods_level: editForm.value.goods_level,
      stock: editForm.value.stock,
      status: editForm.value.statusOn ? 1 : 0,
    })
    ElMessage.success('已保存（槽位变更生效后需重新上架守卫）')
    editVisible.value = false
    load()
  } catch { /* 拦截器已提示 */ }
  saving.value = false
}

onMounted(load)
</script>

<style scoped>
.slot-admin { padding: 4px; }
.header-row { display: flex; align-items: center; gap: 10px; }
.sub { color: var(--el-text-color-secondary); font-size: 12px; font-weight: normal; }
.pagination { margin-top: 12px; display: flex; justify-content: flex-end; }
.form-hint { font-size: 12px; color: var(--el-text-color-secondary); margin-left: 8px; }
.nowrap { white-space: nowrap; }
</style>
