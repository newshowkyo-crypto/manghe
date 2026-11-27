<template>
  <div class="track-settings">
    <el-card>
      <template #header><b>Tracking y postback</b> (TRACK_MOCK activo por defecto; se apaga al cargar credenciales)</template>
      <el-form label-width="200px" style="max-width: 760px">
        <el-form-item label="TRACK_MOCK (solo bitácora, sin envío)"><el-switch v-model="f.track_mock" /></el-form-item>
        <el-divider content-position="left">Meta CAPI</el-divider>
        <el-form-item label="Pixel ID"><el-input v-model="f.meta.pixel_id" /></el-form-item>
        <el-form-item label="Access Token">
          <el-input v-model="f.meta.access_token" :placeholder="f.meta.access_token_masked || 'No configurado'" show-password />
          <div class="hint" v-if="f.meta.has_token && !f.meta.access_token">Configurado (últimos 4: {{ f.meta.access_token_masked }}) — déjalo vacío para conservarlo</div>
        </el-form-item>
        <el-form-item label="test_event_code"><el-input v-model="f.meta.test_event_code" /></el-form-item>
        <el-divider content-position="left">TikTok Events API 2.0</el-divider>
        <el-form-item label="Pixel ID"><el-input v-model="f.tiktok.pixel_id" /></el-form-item>
        <el-form-item label="Access Token">
          <el-input v-model="f.tiktok.access_token" :placeholder="f.tiktok.access_token_masked || 'No configurado'" show-password />
        </el-form-item>
        <el-form-item label="test_event"><el-input v-model="f.tiktok.test_event" /></el-form-item>
        <el-form-item>
          <el-button type="primary" :loading="saving" @click="save">Guardar</el-button>
        </el-form-item>
      </el-form>
    </el-card>
  </div>
</template>

<script>
import api from '../../utils/api'

export default {
  name: 'TrackSettings',
  data() {
    return {
      saving: false,
      f: { track_mock: true, meta: {}, tiktok: {} },
    }
  },
  async mounted() {
    await this.load()
  },
  methods: {
    async load() {
      try {
        const r = await api.get('/track/settings')
        this.f = { ...this.f, ...r.data, meta: { ...r.data.meta }, tiktok: { ...r.data.tiktok } }
      } catch (e) { /* interceptor */ }
    },
    async save() {
      this.saving = true
      try {
        const payload = { track_mock: this.f.track_mock, meta: { pixel_id: this.f.meta.pixel_id, test_event_code: this.f.meta.test_event_code }, tiktok: { pixel_id: this.f.tiktok.pixel_id, test_event: this.f.tiktok.test_event } }
        if (this.f.meta.access_token) payload.meta.access_token = this.f.meta.access_token
        if (this.f.tiktok.access_token) payload.tiktok.access_token = this.f.tiktok.access_token
        await api.post('/track/settings', payload)
        this.$message.success('Guardado')
        await this.load()
      } catch (e) { /* interceptor */ }
      this.saving = false
    },
  },
}
</script>

<style scoped>
.hint { color: #999; font-size: 12px; }
</style>
