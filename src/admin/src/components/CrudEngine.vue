<template>
  <div class="crud-engine">
    <!-- Filter Area -->
    <el-card v-if="searchFields.length" class="filter-card">
      <el-form :inline="true" :model="filters" @submit.prevent>
        <el-form-item v-for="f in searchFields" :key="f.prop" :label="f.label">
          <el-input
            v-if="f.type === 'text'"
            v-model="filters[f.prop]"
            :placeholder="f.label"
            clearable
            style="width: 200px"
          />
          <el-input-number
            v-else-if="f.type === 'number'"
            v-model="filters[f.prop]"
            :placeholder="f.label"
            style="width: 150px"
          />
          <el-select
            v-else-if="f.type === 'select' || f.type === 'switch'"
            v-model="filters[f.prop]"
            :placeholder="f.label"
            clearable
            style="width: 150px"
          >
            <el-option
              v-for="opt in f.options || []"
              :key="opt.value"
              :label="opt.label"
              :value="opt.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item>
          <el-button type="primary" @click="handleSearch">
            <el-icon><Search /></el-icon>Buscar
          </el-button>
          <el-button @click="handleReset">
            <el-icon><Refresh /></el-icon>Limpiar
          </el-button>
        </el-form-item>
      </el-form>
    </el-card>

    <!-- Toolbar -->
    <el-card class="table-card">
      <div class="toolbar">
        <div class="toolbar-left">
          <el-button v-if="canAdd" type="primary" @click="handleAdd">
            <el-icon><Plus /></el-icon>Agregar
          </el-button>
          <el-button v-if="canDelete" type="danger" :disabled="!selected.length" @click="handleBatchDelete">
            <el-icon><Delete /></el-icon>Eliminar selección
          </el-button>
          <el-button v-if="canBatchStatus" :disabled="!selected.length" @click="handleBatchStatus(1)">Habilitar selección</el-button>
          <el-button v-if="canBatchStatus" :disabled="!selected.length" @click="handleBatchStatus(0)">Deshabilitar selección</el-button>
          <el-button v-if="canImport" @click="handleImport">
            <el-icon><Upload /></el-icon>Importar
          </el-button>
          <el-button @click="handleExport">
            <el-icon><Download /></el-icon>Exportar
          </el-button>
        </div>
        <div class="toolbar-right">
          <span class="total">{{ total}} registros</span>
        </div>
      </div>

      <!-- Table -->
      <el-table
        :data="list"
        v-loading="loading"
        border
        stripe
        highlight-current-row
        @selection-change="handleSelectionChange"
        @row-click="handleRowClick"
        max-height="600"
      >
        <el-table-column v-if="canDelete" type="selection" width="50" />
        <el-table-column
          v-for="f in columnFields"
          :key="f.prop"
          :prop="f.prop"
          :label="f.label"
          :width="f.width || 'auto'"
        >
          <template v-if="f.type === 'image'" #default="{ row }">
            <el-image :src="row[f.prop]" style="width: 60px; height: 60px" fit="cover" :preview-src-list="[row[f.prop]]" preview-teleported />
          </template>
          <template v-else-if="f.type === 'switch'" #default="{ row }">
            <el-tag :type="row[f.prop] ? 'success' : 'info'">
              {{ row[f.prop] ? 'Activo' : 'Inactivo' }}
            </el-tag>
          </template>
          <template v-else-if="f.type === 'select'" #default="{ row }">
            <el-tag :type="getTagType(getOptionValue(f, row[f.prop]))">
              {{ getOptionLabel(f, row[f.prop]) }}
            </el-tag>
          </template>
          <template v-else-if="f.type === 'datetime'" #default="{ row }">
            {{ formatDateTime(row[f.prop]) }}
          </template>
        </el-table-column>
        <el-table-column label="Acciones" width="180" fixed="right">
          <template #default="{ row }">
            <el-button v-if="canEdit" type="primary" link @click.stop="handleEdit(row)">
              <el-icon><Edit /></el-icon>Editar
            </el-button>
            <el-button v-if="canDelete" type="danger" link @click.stop="handleDelete(row)">
              <el-icon><Delete /></el-icon>Eliminar
            </el-button>
          </template>
        </el-table-column>
      </el-table>

      <!-- Empty State -->
      <el-empty v-if="!loading && list.length === 0" description="Sin datos" :image-size="100">
        <el-button v-if="canAdd" type="primary" @click="handleAdd">Agregar</el-button>
      </el-empty>

      <!-- Pagination -->
      <el-pagination
        v-if="total > 0"
        class="pagination"
        :current-page="page"
        :page-size="pageSize"
        :total="total"
        :page-sizes="[10, 20, 50, 100]"
        layout="total, sizes, prev, pager, next, jumper"
        @size-change="handleSizeChange"
        @current-change="handlePageChange"
      />
    </el-card>

    <!-- Add/Edit Dialog -->
    <el-dialog
      v-model="dialogVisible"
      :title="dialogTitle"
      width="600px"
      :close-on-click-modal="false"
    >
      <el-form :model="formData" :rules="formRules" ref="formRef" label-width="120px">
        <el-form-item v-for="f in formFields" :key="f.prop" :label="f.label" :prop="f.prop">
          <el-input
            v-if="f.type === 'text'"
            v-model="formData[f.prop]"
            :placeholder="f.label"
          />
          <el-input-number
            v-else-if="f.type === 'number'"
            v-model="formData[f.prop]"
            style="width: 100%"
          />
          <el-input
            v-else-if="f.type === 'textarea'"
            v-model="formData[f.prop]"
            type="textarea"
            :rows="4"
            :placeholder="f.label"
          />
          <el-select
            v-else-if="f.type === 'select'"
            v-model="formData[f.prop]"
            style="width: 100%"
          >
            <el-option
              v-for="opt in f.options || []"
              :key="opt.value"
              :label="opt.label"
              :value="opt.value"
            />
          </el-select>
          <el-switch
            v-else-if="f.type === 'switch'"
            v-model="formData[f.prop]"
            :active-value="1"
            :inactive-value="0"
          />
          <el-date-picker
            v-else-if="f.type === 'datetime'"
            v-model="formData[f.prop]"
            type="datetime"
            style="width: 100%"
          />
          <el-upload
            v-else-if="f.type === 'image'"
            :auto-upload="false"
            :show-file-list="false"
            :on-change="(file) => handleImageChange(file, f.prop)"
          >
            <el-image v-if="formData[f.prop]" :src="formData[f.prop]" style="width: 100px; height: 100px" fit="cover" />
            <el-button v-else>Subir imagen</el-button>
          </el-upload>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">Cancelar</el-button>
        <el-button type="primary" @click="handleSubmit" :loading="submitting">Guardar</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Search, Refresh, Plus, Delete, Download, Upload, Edit } from '@element-plus/icons-vue'
import api from '../utils/api'

const props = defineProps({
  page: { type: Object, required: true }
})

const { page } = props
const table = page.table
const fields = page.fields || []

// API 路径：请求层 baseURL 已是 /admin（utils/api.js），路由为 /:table/<action——不再重复前缀（N45 实测 /admin/admin/… 404）
const apiPath = (action) => `/${table}/${action}`

// N46：按钮可用性按 GET /:table/capabilities 决定；取不到时一律不可用
const caps = ref(null)
const can = (op) => !!(caps.value && Array.isArray(caps.value.operations) && caps.value.operations.includes(op))
const canAdd = computed(() => can('create'))
const canEdit = computed(() => can('update'))
const canDelete = computed(() => can('delete'))
const canImport = computed(() => can('import'))
const canBatchStatus = computed(() => can('batchStatus'))

// 字段Group
const searchFields = computed(() => fields.filter(f => f.search))
const columnFields = computed(() => fields.filter(f => f.column))
const formFields = computed(() => fields.filter(f => f.form))

// 列表Status
const list = ref([])
const loading = ref(false)
const total = ref(0)
const pageNum = ref(1)
const pageSize = ref(20)
const filters = ref({})
const selected = ref([])

// 弹窗Status
const dialogVisible = ref(false)
const dialogTitle = ref('')
const formData = ref({})
const formRef = ref()
const submitting = ref(false)

// 表单验证规则
const formRules = computed(() => {
  const rules = {}
  for (const f of formFields.value) {
    if (f.required) {
      rules[f.prop] = [{ required: true, message: 'Introduce ' + f.label, trigger: 'blur' }]
    }
  }
  return rules
})

// 格式化函数
const getFormatter = (f) => {
  if (f.type === 'datetime') {
    return (row) => formatDateTime(row[f.prop])
  }
  if (f.type === 'select') {
    return (row) => getOptionLabel(f, row[f.prop])
  }
  return undefined
}

const formatDateTime = (val) => {
  if (!val) return ''
  const d = new Date(val)
  if (isNaN(d.getTime())) return val
  return d.toLocaleString('es-MX', { hour12: false })
}

const getOptionLabel = (f, value) => {
  const opt = (f.options || []).find(o => o.value === value)
  return opt ? opt.label : value
}

const getOptionValue = (f, value) => {
  const opt = (f.options || []).find(o => o.value === value)
  return opt ? opt.value : value
}

const formatCell = (value, field) => {
  if (value === null || value === undefined) return ''
  if (field?.type === 'datetime') return formatDateTime(value)
  if (field?.type === 'select') return getOptionLabel(field, value)
  if (field?.type === 'switch') return value ? 'Activo' : 'Inactivo'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

const getTagType = (value) => {
  const map = { 0: 'danger', 1: 'success', 2: 'warning', 3: 'info' }
  return map[value] || 'info'
}

// 加载列表
const loadList = async () => {
  if (!table) return
  loading.value = true
  try {
    // N46：能力集决定按钮（失败时 null → 全部不可用）
    try {
      const capRes = await api.get(apiPath('capabilities'))
      caps.value = (capRes && capRes.data) || null
    } catch (e) { caps.value = null }
    const params = {
      page: pageNum.value,
      limit: pageSize.value,
      ...filters.value
    }
    const res = await api.get(apiPath('list'), { params })
    list.value = res.data?.list || res.data || []
    total.value = res.count || res.data?.total || list.value.length
  } catch (e) {
    // 接口不存在时显示空列表
    list.value = []
    total.value = 0
  } finally {
    loading.value = false
  }
}

// Search
const handleSearch = () => {
  pageNum.value = 1
  loadList()
}

const handleReset = () => {
  filters.value = {}
  pageNum.value = 1
  loadList()
}

// 分
const handlePageChange = (p) => {
  pageNum.value = p
  loadList()
}

const handleSizeChange = (s) => {
  pageSize.value = s
  pageNum.value = 1
  loadList()
}

// 选择
const handleSelectionChange = (rows) => {
  selected.value = rows
}

const handleRowClick = (row) => {
  // 可选：双击Editar
  // handleEdit(row)
}

// Add
const handleAdd = () => {
  formData.value = {}
  dialogTitle.value = 'Agregar'
  dialogVisible.value = true
}

// Edit
const handleEdit = (row) => {
  formData.value = { ...row }
  dialogTitle.value = 'Editar'
  dialogVisible.value = true
}

// Delete
const handleDelete = async (row) => {
  try {
    await ElMessageBox.confirm('¿Eliminar este registro?', 'Confirmar', { type: 'warning' })
    await api.post(apiPath('delete'), { id: row.id })
    ElMessage.success('Eliminado')
    loadList()
  } catch (e) {
    if (e !== 'cancel') ElMessage.error('La eliminación falló')
  }
}

const handleBatchDelete = async () => {
  try {
    await ElMessageBox.confirm(`¿Eliminar ${selected.value.length} registros seleccionados?`, 'Confirmar', { type: 'warning' })
    const ids = selected.value.map(r => r.id)
    await api.post(apiPath('batchDelete'), { ids })
    ElMessage.success('Eliminado')
    loadList()
  } catch (e) {
    if (e !== 'cancel') ElMessage.error('La eliminación falló')
  }
}

// Batch Status
const handleBatchStatus = async (status) => {
  try {
    await ElMessageBox.confirm(`¿${status ? 'Habilitar' : 'Deshabilitar'} ${selected.value.length} registros seleccionados?`, 'Confirmar', { type: 'warning' })
    await api.post(apiPath('batchStatus'), { ids: selected.value.map(r => r.id), status })
    ElMessage.success('Estado actualizado')
    loadList()
  } catch (e) { if (e !== 'cancel') ElMessage.error('Operación falló') }
}

// Import
const handleImport = () => {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.csv'
  input.onchange = async (e) => {
    const file = e.target.files[0]
    if (!file) return
    try {
      const text = await file.text()
      const lines = text.split('\n').filter(l => l.trim())
      if (lines.length < 2) { ElMessage.warning('Sin datos para importar'); return }
      const headers = lines[0].split(',').map(h => h.trim().replace(/"/g, ''))
      const rows = lines.slice(1).map(line => {
        const values = line.split(',').map(v => v.trim().replace(/"/g, ''))
        const row = {}
        headers.forEach((h, i) => { row[h] = values[i] || '' })
        return row
      })
      const res = await api.post(apiPath('import'), { rows })
      ElMessage.success(res.msg || 'Importación correcta')
      loadList()
    } catch (err) {
      ElMessage.error('La importación falló: ' + err.message)
    }
  }
  input.click()
}

// Submit
const handleSubmit = async () => {
  if (!formRef.value) return
  try {
    await formRef.value.validate()
    submitting.value = true
    const isEdit = !!formData.value.id
    const url = isEdit ? apiPath('update') : apiPath('create')
    await api.post(url, formData.value)
    ElMessage.success(isEdit ? 'Actualización correcta' : 'Creación correcta')
    dialogVisible.value = false
    loadList()
  } catch (e) {
    if (e !== 'cancel') ElMessage.error('Operación falló')
  } finally {
    submitting.value = false
  }
}

// Export（N46：逐页取完全部行再生成 CSV——后端单页上限 100，limit:1000 恒 400）
const handleExport = async () => {
  try {
    const keys = columnFields.value.map(f => f.prop)
    const headers = columnFields.value.map(f => f.label)
    const all = []
    let page = 1
    let count = 0
    // 第一页拿 count；之后按页取直到取满 count
    for (;;) {
      const params = { ...filters.value, page, limit: 100 }
      const res = await api.get(apiPath('list'), { params })
      const data = res.data?.list || res.data || []
      count = res.count != null ? res.count : count
      all.push(...data)
      if (data.length < 100 || (count && all.length >= count) || page > 100000) break
      page++
    }
    if (!all.length) {
      ElMessage.warning('Sin datos para exportar')
      return
    }
    // 生成 CSV
    const rows = all.map(row => keys.map(k => formatCell(row[k], columnFields.value.find(f => f.prop === k))))
    const csv = [headers.join(','), ...rows.map(r => r.map(c => `"${c}"`).join(','))].join('\n')
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${table}_${Date.now()}.csv`
    a.click()
    URL.revokeObjectURL(url)
    ElMessage.success('Exportación correcta')
  } catch (e) {
    ElMessage.error('La exportación falló')
  }
}

// ImageUpload（N46：路径与 ImageUpload.vue 一致为 /upload/image；失败保留原值并提示，不再写 blob: 地址）
const handleImageChange = async (file, prop) => {
  const previous = formData.value[prop]
  try {
    const fd = new FormData()
    fd.append('file', file.raw)
    const res = await api.post('/upload/image', fd, {
      headers: { 'Content-Type': 'multipart/form-data' }
    })
    if (res.code === 200 && res.data?.url) {
      formData.value[prop] = res.data.url
    } else {
      // 失败：保留原值（可能是空串或既有 /uploads/... 地址），绝不把本地 blob: 预览写进表单
      formData.value[prop] = previous
      ElMessage.warning('La subida falló; no se cambió la imagen')
    }
  } catch (e) {
    formData.value[prop] = previous
    ElMessage.warning('La subida falló; no se cambió la imagen')
  }
}

// 监听 page 变化
watch(() => page.path, () => {
  pageNum.value = 1
  filters.value = {}
  loadList()
})

onMounted(() => {
  loadList()
})
</script>

<style scoped>
.crud-engine { padding: 16px; }
.filter-card { margin-bottom: 16px; }
.table-card { margin-bottom: 16px; }
.toolbar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
.toolbar-left { display: flex; gap: 8px; }
.toolbar-right { color: #909399; }
.pagination { margin-top: 16px; display: flex; justify-content: flex-end; }
</style>
