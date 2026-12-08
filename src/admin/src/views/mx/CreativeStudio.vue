<template>
  <div class="creative-studio">
    <el-card>
      <template #header><b>Generador de creativos MX</b> (datos ofuscados; demo sin datos)</template>
      <el-form inline>
        <el-form-item label="活动">
          <el-select v-model="campaign" style="width: 160px">
            <el-option label="General" value="general" />
            <el-option label="大乱斗" value="br" />
          </el-select>
        </el-form-item>
        <el-form-item label="Template">
          <el-select v-model="template" style="width: 200px">
            <el-option label="T1 静态 SVG" value="t1" />
            <el-option label="T2 视频分镜" value="t2" />
            <el-option label="T3 轮播" value="t3" />
            <el-option label="BR Eliminado" value="br_eliminated" />
            <el-option label="BR Sobreviviente" value="br_survivor" />
            <el-option label="BR Pool" value="br_pot" />
          </el-select>
        </el-form-item>
        <el-form-item>
          <el-button type="primary" :loading="loading" @click="generate">生成并下载 ZIP</el-button>
        </el-form-item>
      </el-form>
      <div class="sizes-line">尺寸： 468x60 · 728x90 · 300x250 · 320x50 · 1080x1920</div>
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
