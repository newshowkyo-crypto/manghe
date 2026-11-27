<template>
  <div class="creative-studio">
    <el-card>
      <template #header><b>Generador de creativos MX</b> (datos ofuscados; demo sin datos)</template>
      <el-form inline>
        <el-form-item label="Campaña">
          <el-select v-model="campaign" style="width: 160px">
            <el-option label="General" value="general" />
            <el-option label="Batalla Real" value="br" />
          </el-select>
        </el-form-item>
        <el-form-item label="Template">
          <el-select v-model="template" style="width: 200px">
            <el-option label="T1 Estático SVG" value="t1" />
            <el-option label="T2 Video storyboard" value="t2" />
            <el-option label="T3 Carrusel" value="t3" />
            <el-option label="BR Eliminado" value="br_eliminated" />
            <el-option label="BR Sobreviviente" value="br_survivor" />
            <el-option label="BR Pool" value="br_pot" />
          </el-select>
        </el-form-item>
        <el-form-item>
          <el-button type="primary" :loading="loading" @click="generate">Generar y descargar ZIP</el-button>
        </el-form-item>
      </el-form>
      <div class="sizes-line">Tamaños: 468x60 · 728x90 · 300x250 · 320x50 · 1080x1920</div>
    </el-card>
  </div>
</template>

<script>
import api from '../../utils/api'

export default {
  name: 'CreativeStudio',
  data() { return { campaign: 'general', template: 't1', loading: false } },
  methods: {
    async generate() {
      this.loading = true
      try {
        const resp = await api.post('/creative/generate', { campaign_key: this.campaign, template: this.template }, { responseType: 'blob' })
        const blob = resp && resp.data instanceof Blob ? resp.data : new Blob([resp])
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `creative_${this.template}.zip`
        a.click()
        URL.revokeObjectURL(url)
      } catch (e) { /* interceptor */ }
      this.loading = false
    },
  },
}
</script>

<style scoped>
.sizes-line { font-size: 12px; color: #999; margin-top: 8px; }
</style>
