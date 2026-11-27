<template>
  <div class="track-links">
    <el-card>
      <template #header><b>Enlaces promocionales</b></template>
      <el-form inline>
        <el-form-item label="URL destino"><el-input v-model="nu.target_url" style="width: 320px" placeholder="https://…/main/home" /></el-form-item>
        <el-form-item label="Etiqueta"><el-input v-model="nu.label" style="width: 140px" /></el-form-item>
        <el-form-item label="Canal">
          <el-select v-model="nu.channel" style="width: 120px">
            <el-option v-for="c in ['richads', 'pop', 'tiktok', 'meta', 'kol', 'other']" :key="c" :label="c" :value="c" />
          </el-select>
        </el-form-item>
        <el-form-item><el-button type="primary" @click="create">Generar link corto</el-button></el-form-item>
      </el-form>
      <el-table :data="links" v-loading="loading" size="small">
        <el-table-column prop="slug" label="slug" width="110" />
        <el-table-column label="Link corto" min-width="200">
          <template #default="{ row }"><a :href="row.short_url" target="_blank">{{ row.short_url }}</a></template>
        </el-table-column>
        <el-table-column prop="label" label="Etiqueta" width="120" />
        <el-table-column prop="channel" label="Canal" width="90" />
        <el-table-column prop="clicks" label="Clics" width="70" />
        <el-table-column label="Estado" width="90">
          <template #default="{ row }"><el-tag :type="row.status === 'active' ? 'success' : 'info'">{{ row.status }}</el-tag></template>
        </el-table-column>
        <el-table-column label="Acciones" width="120">
          <template #default="{ row }">
            <el-button v-if="row.status === 'active'" size="small" @click="act(row, 'pause')">Pausar</el-button>
            <el-button v-else size="small" @click="act(row, 'resume')">Reanudar</el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-card>
  </div>
</template>

<script>
import api from '../../utils/api'

export default {
  name: 'TrackLinks',
  data() { return { links: [], loading: false, nu: { target_url: '', label: '', channel: 'richads' } } },
  async mounted() { this.load() },
  methods: {
    async load() {
      this.loading = true
      try { const r = await api.get('/track/links'); this.links = r.data.links || [] } catch (e) { /* interceptor */ }
      this.loading = false
    },
    async create() {
      try {
        const r = await api.post('/track/links', this.nu)
        this.$message.success('Link corto: ' + r.data.short_url)
        this.load()
      } catch (e) { /* interceptor */ }
    },
    async act(row, action) {
      try { await api.post('/track/links/' + row.id + '/' + action); this.load() } catch (e) { /* interceptor */ }
    },
  },
}
</script>
