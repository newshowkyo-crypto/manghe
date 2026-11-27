<template>
  <div class="banner-config">
    <el-card>
      <template #header><b>Banners de inicio</b> (sin configuración se muestran 3 banners estáticos)</template>
      <!-- N38：比例与建议尺寸说明（比例来自 sys_config.banner_ratio，缺省 16 / 9；建议宽 1280，高按比例取整） -->
      <p class="ratio-hint">{{ ratioHint }}</p>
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
const ratioHint = ref('')

onMounted(async () => {
  try {
    const r = await api.get('/banners')
    rows.value = (r.data && r.data.banners) || []
    // N38：比例与建议尺寸说明（西语）
    const ratio = (r.data && r.data.ratio) || '16 / 9'
    const m = /^\s*(\d+)\s*\/\s*(\d+)\s*$/.exec(String(ratio))
    const w = 1280
    const h = m ? Math.round(w * Number(m[2]) / Number(m[1])) : 720
    ratioHint.value = `Proporción: ${ratio} · Tamaño sugerido: ${w} × ${h} px · La imagen se recorta al centro, no se estira.`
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
.ratio-hint { margin: 0 0 8px; font-size: 13px; color: #606266; }
</style>
