<template>
  <div class="track-links">
    <el-card>
      <template #header><b>推广链接</b></template>
      <el-form inline>
        <el-form-item label="目标 URL"><el-input v-model="nu.target_url" style="width: 320px" placeholder="https://…/main/home" /></el-form-item>
        <el-form-item label="标签"><el-input v-model="nu.label" style="width: 140px" /></el-form-item>
        <el-form-item label="渠道">
          <el-select v-model="nu.channel" style="width: 120px">
            <el-option v-for="c in ['richads', 'pop', 'tiktok', 'meta', 'kol', 'other']" :key="c" :label="channelName(c)" :value="c" />
          </el-select>
        </el-form-item>
        <el-form-item><el-button type="primary" @click="create">生成短链</el-button></el-form-item>
      </el-form>
      <el-table :data="links" v-loading="loading" size="small">
        <el-table-column prop="slug" label="短链标识" width="110" />
        <el-table-column label="短链" min-width="200">
          <template #default="{ row }"><a :href="row.short_url" target="_blank">{{ row.short_url }}</a></template>
        </el-table-column>
        <el-table-column prop="label" label="标签" width="120" />
        <el-table-column label="渠道" width="90">
          <template #default="{ row }">{{ channelName(row.channel) }}</template>
        </el-table-column>
        <el-table-column prop="clicks" label="点击" width="70" />
        <el-table-column label="状态" width="90">
          <template #default="{ row }"><el-tag :type="row.status === 'active' ? 'success' : 'info'">{{ row.status === 'active' ? '启用' : '已暂停' }}</el-tag></template>
        </el-table-column>
        <el-table-column label="操作" width="120">
          <template #default="{ row }">
            <el-button v-if="row.status === 'active'" size="small" @click="act(row, 'pause')">暂停</el-button>
            <el-button v-else size="small" @click="act(row, 'resume')">恢复</el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-card>
  </div>
</template>

<script>
import api from '../../utils/api'

// 渠道标识 → 显示名；提交给接口的仍是标识
const CHANNELS = { richads: 'RichAds', pop: '弹窗', tiktok: 'TikTok', meta: 'Meta', kol: 'KOL', other: '其他' }

export default {
  name: 'TrackLinks',
  data() { return { links: [], loading: false, nu: { target_url: '', label: '', channel: 'richads' } } },
  async mounted() { this.load() },
  methods: {
    channelName: (c) => CHANNELS[c] || c,
    async load() {
      this.loading = true
      try { const r = await api.get('/track/links'); this.links = r.data.links || [] } catch (e) { /* interceptor */ }
      this.loading = false
    },
    async create() {
      try {
        const r = await api.post('/track/links', this.nu)
        this.$message.success('短链: ' + r.data.short_url)
        this.load()
      } catch (e) { /* interceptor */ }
    },
    async act(row, action) {
      try { await api.post('/track/links/' + row.id + '/' + action); this.load() } catch (e) { /* interceptor */ }
    },
  },
}
</script>
