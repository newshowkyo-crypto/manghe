<template>
  <div class="crud-engine">
    <!-- Filter Area -->
    <el-card v-if="searchFields.length" class="filter-card">
      <el-form aria-label="筛选记录" :inline="true" :model="filters" @submit.prevent>
        <el-form-item v-for="f in searchFields" :key="f.prop" :label="f.label">
          <el-input
            v-if="f.type === 'text'"
            v-model="filters[f.prop]"
            :placeholder="'输入' + f.label + '关键字'"
            clearable
            style="width: 200px"
            :aria-label="f.label"
            @keyup.enter="handleSearch"
          />
          <el-input-number
            v-else-if="f.type === 'number'"
            v-model="filters[f.prop]"
            :placeholder="f.label"
            style="width: 150px"
            :aria-label="f.label"
          />
          <el-select
            v-else-if="f.type === 'select' || f.type === 'switch'"
            v-model="filters[f.prop]"
            :placeholder="f.label"
            clearable
            style="width: 150px"
            :aria-label="f.label"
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
            <el-icon><Search /></el-icon>搜索
          </el-button>
          <el-button @click="handleReset">
            <el-icon><Refresh /></el-icon>清空
          </el-button>
        </el-form-item>
      </el-form>
    </el-card>

    <!-- Toolbar -->
    <el-card class="table-card">
      <div class="toolbar">
        <div class="toolbar-left">
          <el-button v-if="canAdd" type="primary" @click="handleAdd">
            <el-icon><Plus /></el-icon>新增
          </el-button>
          <el-button v-if="canBatchDelete" type="danger" :disabled="!selected.length" @click="handleBatchDelete">
            <el-icon><Delete /></el-icon>删除所选
          </el-button>
          <el-button v-if="canBatchStatus" :disabled="!selected.length" @click="handleBatchStatus(1)">批量启用</el-button>
          <el-button v-if="canBatchStatus" :disabled="!selected.length" @click="handleBatchStatus(0)">批量停用</el-button>
          <el-button v-if="canImport" @click="handleImport">
            <el-icon><Upload /></el-icon>导入
          </el-button>
          <el-button @click="handleExport">
            <el-icon><Download /></el-icon>导出
          </el-button>
        </div>
        <div class="toolbar-right">
          <span class="total" role="status">{{ total }} 条记录</span>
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
        <el-table-column v-if="canBatchDelete" type="selection" width="50" />
        <el-table-column
          v-for="f in columnFields"
          :key="f.prop"
          :prop="f.prop"
          :label="f.label"
          :width="f.width"
          :min-width="f.width ? undefined : (f.type === 'datetime' ? 160 : 110)"
          :show-overflow-tooltip="f.type !== 'image'"
        >
          <!-- 文字列统一走显示文本（去标签、去浮点误差），悬停看全文 -->
          <template v-if="PLAIN_TYPES.includes(f.type)" #default="{ row }">{{ displayText(row[f.prop], f) }}</template>
          <template v-if="f.type === 'image'" #default="{ row }">
            <el-image v-if="row[f.prop]" :src="row[f.prop]" alt="" style="width: 60px; height: 60px" fit="cover" :preview-src-list="[row[f.prop]]" preview-teleported />
            <span v-else class="cell-empty">—</span>
          </template>
          <template v-else-if="f.type === 'switch'" #default="{ row }">
            <el-tag :type="row[f.prop] ? 'success' : 'info'">
              {{ row[f.prop] ? '启用' : '停用' }}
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
        <el-table-column v-if="canEdit || canDelete" label="操作" width="180" fixed="right">
          <template #default="{ row }">
            <el-button v-if="canEdit" type="primary" link @click.stop="handleEdit(row)">
              <el-icon><Edit /></el-icon>编辑
            </el-button>
            <el-button v-if="canDelete" type="danger" link @click.stop="handleDelete(row)">
              <el-icon><Delete /></el-icon>删除
            </el-button>
          </template>
        </el-table-column>
        <template #empty>
          <el-empty
            v-if="!loading && list.length === 0"
            :description="loadError ? '加载失败' : hasFilters ? '没有符合条件的记录' : '暂无数据'"
            :image-size="100"
          >
            <el-button v-if="loadError" @click="loadList">重新加载</el-button>
            <el-button v-else-if="hasFilters" @click="handleReset">清空筛选</el-button>
            <el-button v-else-if="canAdd" type="primary" @click="handleAdd">新增</el-button>
          </el-empty>
        </template>
      </el-table>

      <!-- Pagination -->
      <el-pagination
        v-if="total > 0"
        class="pagination"
        v-model:current-page="pageNum"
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
            :aria-label="f.label"
          />
          <el-input-number
            v-else-if="f.type === 'number'"
            v-model="formData[f.prop]"
            style="width: 100%"
            :aria-label="f.label"
          />
          <el-input
            v-else-if="f.type === 'textarea'"
            v-model="formData[f.prop]"
            type="textarea"
            :rows="4"
            :placeholder="f.label"
            :aria-label="f.label"
          />
          <el-select
            v-else-if="f.type === 'select'"
            v-model="formData[f.prop]"
            style="width: 100%"
            :aria-label="f.label"
          >
            <el-option
              v-for="opt in f.options || []"
              :key="opt.value"
              :label="opt.label"
              :value="opt.value"
            />
          </el-select>
          <!-- 新增时该字段还没有值：直接绑 undefined 会让 ElSwitch 在控制台报「model-value 必须是 active-value 或 inactive-value」。
               显示时按「停用」兜底，未改动则提交数据里仍不带该字段（与此前一致） -->
          <el-switch
            v-else-if="f.type === 'switch'"
            :model-value="formData[f.prop] ?? 0"
            :active-value="1"
            :inactive-value="0"
            @update:model-value="(v) => { formData[f.prop] = v }"
          />
          <el-date-picker
            v-else-if="f.type === 'datetime'"
            v-model="formData[f.prop]"
            type="datetime"
            style="width: 100%"
            :aria-label="f.label"
          />
          <el-upload
            v-else-if="f.type === 'image'"
            :auto-upload="false"
            :show-file-list="false"
            :on-change="(file) => handleImageChange(file, f.prop)"
          >
            <el-image v-if="formData[f.prop]" :src="formData[f.prop]" :alt="f.label" style="width: 100px; height: 100px" fit="cover" />
            <el-button v-else>上传图片</el-button>
          </el-upload>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleSubmit" :loading="submitting">保存</el-button>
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
// 记录页（注册表 readonly）只看列表；新增 / 编辑 / 导入要有可填的字段，批量启停要求表里有 status 列——
// 按钮只在对应操作真能完成时出现，避免点开空表单或必然报错
const canAdd = computed(() => can('create') && !page.readonly && !page.noCreate && formFields.value.length > 0)
const canEdit = computed(() => can('update') && !page.readonly && formFields.value.length > 0)
const canDelete = computed(() => can('delete') && !page.readonly)
const canBatchDelete = computed(() => can('batchDelete') && !page.readonly)
const canImport = computed(() => can('import') && !page.readonly && !page.noCreate && formFields.value.length > 0)
const canBatchStatus = computed(() => can('batchStatus') && !page.readonly && columnFields.value.some((f) => f.prop === 'status'))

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
// 加载失败与「没有数据」是两回事：失败时留出错态，运营能重试
const loadError = ref(false)
const hasFilters = computed(() => Object.values(filters.value).some((v) => v !== '' && v !== undefined && v !== null))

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
      // 下拉在改值时即校验；文案按控件区分「选择 / 输入」
      const picker = f.type === 'select' || f.type === 'datetime'
      rules[f.prop] = [{ required: true, message: (picker ? '请选择' : '请输入') + f.label, trigger: picker ? 'change' : 'blur' }]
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
  return d.toLocaleString('zh-CN', { hour12: false })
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
  if (field?.type === 'switch') return value ? '启用' : '停用'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

// 列表里显示用的文本：带标签的内容（协议正文等）去掉标签只留文字；数字去掉浮点误差（0.12000000000000001 → 0.12）
const PLAIN_TYPES = ['text', 'textarea', 'number']
const HTML_LIKE = /<[a-z][\s\S]*>/i
const NAMED = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", hellip: '…', mdash: '—', ndash: '–' }
// 去标签只靠字符串替换，不经过 innerHTML：列表里的内容不会被当成页面结构解析
const plainText = (s) => s
  .replace(/<[^>]*>/g, ' ')
  .replace(/&#(x[0-9a-f]+|\d+);/gi, (m, n) => { const code = n[0].toLowerCase() === 'x' ? parseInt(n.slice(1), 16) : parseInt(n, 10); return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m })
  .replace(/&([a-z]+);/gi, (m, k) => NAMED[k.toLowerCase()] ?? m)
  .replace(/\s+/g, ' ')
  .trim()
const displayText = (value, field) => {
  if (value === null || value === undefined) return ''
  if (typeof value === 'number') return Number.isInteger(value) ? String(value) : String(Number(value.toPrecision(12)))
  const s = String(value)
  return HTML_LIKE.test(s) ? plainText(s) : s
}
// 删除确认里点名的记录：第一个有值的文字列
const recordLabel = (row) => {
  const f = columnFields.value.find((x) => PLAIN_TYPES.includes(x.type) && x.prop !== 'id' && row[x.prop] !== null && row[x.prop] !== undefined && row[x.prop] !== '')
  const text = f ? displayText(row[f.prop], f) : ''
  return text ? `「${text}」` : `#${row.id}`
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
    loadError.value = false
  } catch (e) {
    // 具体原因由请求层提示；这里只把状态记成「加载失败」，不显示成「暂无数据」
    list.value = []
    total.value = 0
    loadError.value = true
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
  // 可选：双击编辑
  // handleEdit(row)
}

// Add
const handleAdd = () => {
  formData.value = {}
  dialogTitle.value = '新增'
  dialogVisible.value = true
}

// Edit
const handleEdit = (row) => {
  formData.value = { ...row }
  dialogTitle.value = '编辑'
  dialogVisible.value = true
}

// Delete（确认框点名记录；请求失败的具体原因由请求层提示，这里不再叠加一句笼统提示）
const handleDelete = async (row) => {
  try {
    await ElMessageBox.confirm(`确定删除 ${recordLabel(row)} 吗？删除后无法恢复。`, '删除确认', { type: 'warning', confirmButtonText: '删除' })
    await api.post(apiPath('delete'), { id: row.id })
    ElMessage.success('已删除')
    loadList()
  } catch (e) { /* 取消，或已由请求层提示 */ }
}

const handleBatchDelete = async () => {
  try {
    await ElMessageBox.confirm(`确定删除所选的 ${selected.value.length} 条记录吗？删除后无法恢复。`, '删除确认', { type: 'warning', confirmButtonText: '删除' })
    const ids = selected.value.map(r => r.id)
    await api.post(apiPath('batchDelete'), { ids })
    ElMessage.success('已删除')
    loadList()
  } catch (e) { /* 取消，或已由请求层提示 */ }
}

// Batch Status
const handleBatchStatus = async (status) => {
  try {
    await ElMessageBox.confirm(`确定${status ? '启用' : '停用'}所选的 ${selected.value.length} 条记录吗？`, '确认', { type: 'warning' })
    await api.post(apiPath('batchStatus'), { ids: selected.value.map(r => r.id), status })
    ElMessage.success('状态已更新')
    loadList()
  } catch (e) { /* 取消，或已由请求层提示 */ }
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
      if (lines.length < 2) { ElMessage.warning('没有可导入的数据'); return }
      const headers = lines[0].split(',').map(h => h.trim().replace(/"/g, ''))
      const rows = lines.slice(1).map(line => {
        const values = line.split(',').map(v => v.trim().replace(/"/g, ''))
        const row = {}
        headers.forEach((h, i) => { row[h] = values[i] || '' })
        return row
      })
      const res = await api.post(apiPath('import'), { rows })
      const { inserted = 0, failed = 0 } = res.data || {}
      if (failed) ElMessage.warning(`导入完成：${inserted} 条成功，${failed} 条失败，请核对后重新导入失败的行`)
      else ElMessage.success(`导入完成：${inserted} 条成功`)
      loadList()
    } catch (err) {
      // 接口拒绝的原因拦截器已提示，这里只兜非接口错误
      if (!err?.businessCode && !err?.response) ElMessage.error('导入失败：' + err.message)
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
    ElMessage.success(isEdit ? '更新成功' : '创建成功')
    dialogVisible.value = false
    loadList()
  } catch (e) {
    // 校验不过时表单里已有红字提示，请求失败的原因由请求层提示——不再叠加一句笼统的「操作失败」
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
      ElMessage.warning('没有可导出的数据')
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
    ElMessage.success('导出成功')
  } catch (e) {
    // 请求失败的原因由请求层提示；只有生成本地文件时的错误才在这里提示
    if (!e?.businessCode && !e?.response) ElMessage.error('导出失败')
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
      ElMessage.warning('上传失败，图片未更改')
    }
  } catch (e) {
    formData.value[prop] = previous
    ElMessage.warning('上传失败，图片未更改')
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
.filter-card :deep(.el-card__body) { padding-bottom: 0; }
.filter-card :deep(.el-form-item) { margin-inline-end: 18px; }
.table-card :deep(.el-table__empty-text) { line-height: 1.5; width: 100%; }
.filter-card { margin-bottom: 16px; }
.table-card { margin-bottom: 16px; }
.toolbar { display: flex; flex-wrap: wrap; gap: 12px; justify-content: space-between; align-items: center; margin-bottom: 16px; }
.toolbar-left { display: flex; flex-wrap: wrap; gap: 8px; }
.toolbar-left .el-button { margin: 0; }
.toolbar-right { font-size: 14px; font-variant-numeric: tabular-nums; color: var(--el-text-color-secondary); }
.pagination { margin-top: 16px; display: flex; justify-content: flex-end; }
/* 封面为空：显示占位符而不是组件默认的灰色加载块 */
.cell-empty { color: var(--el-text-color-placeholder); }
</style>
