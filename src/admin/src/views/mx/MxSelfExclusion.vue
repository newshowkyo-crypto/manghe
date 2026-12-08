<template>
  <div class="mx-self-exclusion">
    <el-card>
      <template #header><b>自愿排除——列表（只读）</b> · 不提供解除入口 desde el panel (G-55)</template>
      <el-table :data="list" v-loading="loading" style="width: 100%">
        <el-table-column prop="id" label="ID" width="80" />
        <el-table-column prop="mobile" label="手机号" width="140" />
        <el-table-column prop="nickname" label="别名" min-width="140" />
        <el-table-column label="期限" width="140">
          <template #default="{ row }">
            <el-tag :type="row.permanent ? 'danger' : 'warning'">{{ row.permanent ? '永久' : '临时' }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="self_excluded_at" label="开始" width="180" />
        <el-table-column label="结束" width="180">
          <template #default="{ row }">{{ row.self_excluded_until || '—' }}</template>
        </el-table-column>
        <el-table-column label="状态" width="130">
          <template #default="{ row }">
            <el-tag :type="row.active ? 'danger' : 'info'">{{ row.active ? '启用' : '已过期' }}</el-tag>
          </template>
        </el-table-column>
      </el-table>
    </el-card>
  </div>
</template>

<script>
import api from '../../utils/api'

export default {
  name: 'MxSelfExclusion',
  data() { return { list: [], loading: false } },
  async mounted() {
    this.loading = true
    try { const r = await api.get('/mx/self_exclusion/list'); this.list = (r.data && r.data.list) || [] } catch (e) { /* interceptor */ }
    this.loading = false
  },
}
</script>
