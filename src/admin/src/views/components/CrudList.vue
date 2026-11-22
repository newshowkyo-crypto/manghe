<template>
  <div class="crud-page">
    <div class="page-header">
      <h2>{{ title }}</h2>
      <el-button v-if="canCreate" type="primary" @click="handleCreate">Nuevo</el-button>
    </div>

    <div class="search-bar" v-if="searchFields.length">
      <el-form :inline="true" :model="searchForm">
        <el-form-item v-for="field in searchFields" :key="field" :label="fieldLabels[field] || field">
          <el-input v-model="searchForm[field]" :placeholder="fieldLabels[field] || field" clearable />
        </el-form-item>
        <el-form-item>
          <el-button type="primary" @click="handleSearch">搜索</el-button>
          <el-button @click="handleReset">重置</el-button>
        </el-form-item>
      </el-form>
    </div>

    <el-table :data="tableData" v-loading="loading" border stripe>
      <el-table-column v-for="col in displayColumns" :key="col" :prop="col" :label="fieldLabels[col] || col" :width="colWidth(col)" />
      <el-table-column label="Acciones" width="200" fixed="right">
        <template #default="{ row }">
          <el-button size="small" @click="handleView(row)">查看</el-button>
          <el-button v-if="canUpdate" size="small" type="primary" @click="handleEdit(row)">Editar</el-button>
          <el-button v-if="canDelete" size="small" type="danger" @click="handleDelete(row)">Eliminar</el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-pagination
      v-model:current-page="pagination.page"
      v-model:page-size="pagination.limit"
      :total="pagination.total"
      :page-sizes="[10, 20, 50, 100]"
      layout="total, sizes, prev, pager, next"
      @size-change="fetchData"
      @current-change="fetchData"
    />

    <el-dialog v-model="dialogVisible" :title="dialogTitle" width="600px">
      <el-form :model="formData" label-width="120px">
        <el-form-item v-for="field in formFields" :key="field" :label="fieldLabels[field] || field">
          <el-input v-if="!fieldTypes[field] || fieldTypes[field] === 'text'" v-model="formData[field]" />
          <el-input-number v-else-if="fieldTypes[field] === 'number'" v-model="formData[field]" />
          <el-switch v-else-if="fieldTypes[field] === 'switch'" v-model="formData[field]" />
          <el-select v-else-if="fieldTypes[field] === 'select'" v-model="formData[field]">
            <el-option v-for="opt in fieldOptions[field]" :key="opt.value" :label="opt.label" :value="opt.value" />
          </el-select>
          <el-date-picker v-else-if="fieldTypes[field] === 'datetime'" v-model="formData[field]" type="datetime" />
          <image-upload v-else-if="fieldTypes[field] === 'image'" v-model="formData[field]" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">Cancelar</el-button>
        <el-button type="primary" @click="handleSave">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import api from '../../utils/api'
import ImageUpload from '../../components/ImageUpload.vue' // H01

const props = defineProps({
  title: { type: String, required: true },
  table: { type: String, required: true },
  searchFields: { type: Array, default: () => [] },
  formFields: { type: Array, default: () => [] },
  displayColumns: { type: Array, default: () => [] },
  fieldLabels: { type: Object, default: () => ({}) },
  fieldTypes: { type: Object, default: () => ({}) },
  fieldOptions: { type: Object, default: () => ({}) },
})

const loading = ref(false)
const tableData = ref([])
const searchForm = reactive({})
const formData = reactive({})
const dialogVisible = ref(false)
const dialogTitle = ref('')
const isEdit = ref(false)
const editId = ref(null)
const pagination = reactive({ page: 1, limit: 20, total: 0 })

const canCreate = computed(() => props.formFields.length > 0)
const canUpdate = computed(() => props.formFields.length > 0)
const canDelete = computed(() => true)

const colWidth = (name) => {
  if (name === 'id') return 80
  if (name.includes('image') || name.includes('cover') || name.includes('avatar')) return 120
  if (name.includes('content') || name.includes('desc') || name.includes('remark')) return 200
  return 150
}

const fetchData = async () => {
  loading.value = true
  try {
    const res = await api.get(`/${props.table}/list`, {
      params: { page: pagination.page, limit: pagination.limit, ...searchForm },
    })
    if (res.code === 0) {
      tableData.value = res.data
      pagination.total = res.count
    }
  } catch (e) {
    ElMessage.error('加载失败')
  } finally {
    loading.value = false
  }
}

const handleSearch = () => { pagination.page = 1; fetchData() }
const handleReset = () => { Object.keys(searchForm).forEach(k => delete searchForm[k]); pagination.page = 1; fetchData() }
const handleCreate = () => {
  isEdit.value = false; editId.value = null; dialogTitle.value = 'Nuevo'
  Object.keys(formData).forEach(k => delete formData[k])
  props.formFields.forEach(f => { formData[f] = props.fieldTypes[f] === 'switch' ? false : '' })
  dialogVisible.value = true
}
const handleEdit = (row) => {
  isEdit.value = true; editId.value = row.id; dialogTitle.value = 'Editar'
  props.formFields.forEach(f => { formData[f] = row[f] ?? '' })
  dialogVisible.value = true
}
const handleView = (row) => { ElMessage.info(JSON.stringify(row, null, 2)) }
const handleDelete = async (row) => {
  try {
    await ElMessageBox.confirm('确定Eliminar？', '提示', { type: 'warning' })
    const res = await api.post(`/${props.table}/delete`, { id: row.id })
    if (res.code === 200) { ElMessage.success('Eliminar成功'); fetchData() }
  } catch (e) { if (e !== 'cancel') ElMessage.error('Eliminar失败') }
}
const handleSave = async () => {
  try {
    const res = isEdit.value
      ? await api.post(`/${props.table}/update`, { id: editId.value, ...formData })
      : await api.post(`/${props.table}/create`, { ...formData })
    if (res.code === 200) { ElMessage.success('Guardado'); dialogVisible.value = false; fetchData() }
    else ElMessage.error(res.msg || '保存失败')
  } catch (e) { ElMessage.error('保存失败') }
}

onMounted(fetchData)
</script>

<style scoped>
.crud-page { padding: 20px; }
.page-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; }
.search-bar { margin-bottom: 20px; }
.el-pagination { margin-top: 20px; justify-content: flex-end; }
</style>
