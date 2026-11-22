<template>
  <div class="banner-config">
    <el-card>
      <template #header><b>Banners Home</b>（H02：空配置=前台静态 3 张兜底）</template>
      <el-table :data="rows" size="small">
        <el-table-column label="Imagen" width="220">
          <template #default="{ row }"><image-upload v-model="row.url" /></template>
        </el-table-column>
        <el-table-column label="Link (opcional)" width="240">
          <template #default="{ row }"><el-input v-model="row.link" placeholder="/box/8001" /></template>
        </el-table-column>
        <el-table-column label="Sort" width="120">
          <template #default="{ row }"><el-input-number v-model="row.sort" :min="1" size="small" controls-position="right" /></template>
        </el-table-column>
        <el-table-column label="" width="90">
          <template #default="{ row }"><el-button size="small" type="danger" plain @click="del(row)">Borrar</el-button></template>
        </el-table-column>
      </el-table>
      <el-button style="margin-top: 10px" @click="add">+ Añadir banner</el-button>
      <el-button type="primary" style="margin-top: 10px" :loading="saving" @click="save">Guardar</el-button>
    </el-card>
  </div>
</template>

<script setup>
// H02：banner 管理页（ImageUpload + link + sort，保存至 /admin/banners）
import { ref, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import api from '../../utils/api'
import ImageUpload from '../../components/ImageUpload.vue'

const rows = ref([])
const saving = ref(false)

onMounted(async () => {
  try {
    const r = await api.get('/banners')
    rows.value = (r.data && r.data.banners) || []
  } catch (e) { /* interceptor */ }
})

function add() { rows.value.push({ id: Date.now(), url: '', link: '', sort: rows.value.length + 1 }) }
function del(row) { rows.value = rows.value.filter((r) => r !== row) }

async function save() {
  saving.value = true
  try {
    const res = await api.post('/banners', { banners: rows.value })
    if (res.code === 200) { rows.value = res.data.banners; ElMessage.success('Guardado') }
  } catch (e) { /* interceptor */ }
  saving.value = false
}
</script>

<style scoped>
.banner-config { padding: 4px; }
</style>
