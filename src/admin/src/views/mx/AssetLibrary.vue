<template>
  <div class="asset-library">
    <el-card class="table-card">
      <div class="toolbar">
        <div class="toolbar-left">
          <el-input v-model="search" placeholder="按文件名搜索" clearable style="width: 220px" @input="debouncedLoad" />
          <el-select v-model="type" style="width: 140px" @change="load">
            <el-option label="全部类型" value="all" />
            <el-option label="图片" value="image" />
            <el-option label="音频" value="audio" />
            <el-option label="孤儿素材（无引用）" value="orphan" />
          </el-select>
          <el-select v-model="source" style="width: 150px" @change="load">
            <el-option label="全部来源" value="" />
            <el-option label="运营上传" value="upload" />
            <el-option label="内置素材" value="builtin" />
          </el-select>
          <el-button @click="load">刷新</el-button>
        </div>
        <div class="toolbar-right summary">
          <span v-if="summary">库记录 {{ summary.db_records }} · 目录文件 {{ summary.dir_files }} ·
            <el-tag v-if="summary.orphan_files" type="warning" size="small">孤儿 {{ summary.orphan_files }}</el-tag>
            <el-tag v-if="summary.bad_mime_files" type="danger" size="small">坏类型 {{ summary.bad_mime_files }}</el-tag>
          </span>
        </div>
      </div>

      <el-table :data="list" v-loading="loading" border stripe max-height="620">
        <el-table-column label="缩略图" width="90">
          <template #default="{ row }">
            <el-image v-if="row.class === 'image'" :src="row.url" alt="" style="width: 60px; height: 60px" fit="cover" :preview-src-list="[row.url]" preview-teleported />
            <el-icon v-else size="28"><Document /></el-icon>
          </template>
        </el-table-column>
        <el-table-column prop="filename" label="文件名" min-width="200" show-overflow-tooltip />
        <el-table-column prop="hash" label="SHA-256（前16）" width="140" />
        <el-table-column prop="mime" label="类型" width="110" />
        <el-table-column label="大小" width="90">
          <template #default="{ row }">{{ formatBytes(row.bytes) }}</template>
        </el-table-column>
        <el-table-column label="来源" width="110">
          <template #default="{ row }">
            <el-tag size="small" :type="row.db_recorded ? 'success' : 'warning'">{{ row.builtin ? (row.builtin_tree === 'mx_generated' ? '内置·生成' : '内置·前台') : (row.db_recorded ? '上传记录' : '目录孤儿') }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="引用" width="150">
          <template #default="{ row }">
            <span v-if="row.orphan"><el-tag type="danger" size="small">无引用</el-tag></span>
            <span v-else class="ref-detail">商品 {{ row.refs.goods }} · 盒 {{ row.refs.blind_box }} · 槽位 {{ row.refs.slots }} · 横幅 {{ row.refs.banners }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="created_at" label="上传时间" width="160">
          <template #default="{ row }">{{ formatDateTime(row.created_at) }}</template>
        </el-table-column>
      </el-table>

      <el-empty v-if="!loading && list.length === 0" description="素材库为空——在商品/盲盒/横幅页面上传图片后会出现在这里" />

      <el-pagination
        v-if="total > 0"
        class="pagination"
        :current-page="page"
        :page-size="pageSize"
        :total="total"
        layout="total, prev, pager, next"
        @current-change="(p) => { page = p; load() }"
      />
    </el-card>
  </div>
</template>

<script setup>
// U08（LOOP-U）：素材库——列表/搜索/类型过滤/缩略图/原图预览/hash/来源/引用数/孤儿检查。
import { ref, onMounted } from 'vue'
import { Document } from '@element-plus/icons-vue'
import api from '../../utils/api'

const list = ref([])
const loading = ref(false)
const total = ref(0)
const page = ref(1)
const pageSize = 20
const search = ref('')
const type = ref('all')
const source = ref('')
const summary = ref(null)

const formatBytes = (b) => {
  if (b == null) return ''
  if (b < 1024) return b + ' B'
  if (b < 1048576) return (b / 1024).toFixed(1) + ' KB'
  return (b / 1048576).toFixed(2) + ' MB'
}
const formatDateTime = (v) => (v ? String(v).replace('T', ' ').slice(0, 19) : '—（目录文件）')

async function load() {
  loading.value = true
  try {
    const res = await api.get('/assets/list', { params: { search: search.value, type: type.value, source: source.value, page: page.value, limit: pageSize } })
    list.value = res.data || []
    total.value = res.count || 0
  } catch { list.value = []; total.value = 0 }
  try {
    const s = await api.get('/assets/summary')
    summary.value = s.data || null
  } catch { summary.value = null }
  loading.value = false
}
let timer = null
function debouncedLoad() { clearTimeout(timer); timer = setTimeout(load, 300) }

onMounted(load)
</script>

<style scoped>
.asset-library { padding: 4px; }
.toolbar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
.toolbar-left { display: flex; gap: 8px; }
.summary { color: var(--el-text-color-secondary); font-size: 13px; }
.ref-detail { font-size: 12px; color: #606266; }
</style>
