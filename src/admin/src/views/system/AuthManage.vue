<template>
  <div class="auth-manage">
    <h2>权限管理</h2>
    <div class="auth-layout">
      <div class="role-list">
        <div class="role-item" v-for="role in roles" :key="role.id" :class="{ active: currentRole?.id === role.id }" @click="selectRole(role)">
          <span class="role-name">{{ role.name }}</span>
          <el-tag size="small" :type="role.status === 1 ? 'success' : 'danger'">{{ role.status === 1 ? '启用' : '已停用' }}</el-tag>
        </div>
      </div>
      <div class="permission-tree">
        <div class="tree-header">
          <h3>{{ currentRole?.name || '—' }} 的权限</h3>
          <el-button type="primary" @click="savePermissions" :disabled="!currentRole">保存</el-button>
        </div>
        <el-tree
          ref="treeRef"
          :data="permissionTree"
          show-checkbox
          node-key="id"
          :default-checked-keys="checkedKeys"
          @check="handleCheck"
        >
          <template #default="{ node, data }">
            <span class="tree-node">
              <span class="node-label">{{ node.label }}</span>
            </span>
          </template>
        </el-tree>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import api from '../../utils/api'

// N49（G-82）：权限树从 PERMISSION_CATALOG 渲染（经 GET /auth/catalog 下发的同一份目录），
// 节点 id = 资源.动作——保存后 auth_group.rules 就是后端 requirePermission 认的格式（无冒号标识）。
const roles = ref([])
const currentRole = ref(null)
const treeRef = ref(null)
const checkedKeys = ref([])
const permissionTree = ref([])

const buildTree = (catalog) => {
  const byResource = new Map()
  for (const key of Object.keys(catalog)) {
    const [resource, action] = key.split('.')
    if (!byResource.has(resource)) byResource.set(resource, [])
    byResource.get(resource).push({ id: key, label: key })
  }
  return [...byResource.entries()].map(([resource, children]) => ({ id: resource, label: resource, children }))
}

const loadCatalog = async () => {
  const res = await api.get('/auth/catalog')
  permissionTree.value = buildTree((res && res.data && res.data.catalog) || {})
}

const selectRole = (role) => {
  currentRole.value = role
  loadPermissions(role)
}

const loadPermissions = async (role) => {
  try {
    const res = await api.get(`/auth/permissions/${role.id}`)
    if (res.code === 0) {
      // 只勾叶子节点（资源.动作）；目录里存在的才勾
      const ids = new Set(permissionTree.value.flatMap((g) => (g.children || []).map((c) => c.id)))
      checkedKeys.value = (res.data || []).filter((k) => ids.has(k))
    }
  } catch (e) {
    checkedKeys.value = []
  }
}

const handleCheck = () => {
  // tree check event
}

const savePermissions = async () => {
  if (!treeRef.value) return
  // 只保存叶子（资源.动作）——父节点 id（纯资源名）表示只读默认，后端 parseRules 也认，但树勾选语义以叶子为准
  const leaves = treeRef.value.getCheckedKeys().filter((k) => String(k).includes('.'))
  const halfLeaves = treeRef.value.getHalfCheckedKeys().filter((k) => String(k).includes('.'))
  try {
    await api.post('/auth/permissions', {
      role_id: currentRole.value.id,
      permissions: [...leaves, ...halfLeaves],
    })
    ElMessage.success('权限已保存')
  } catch (e) {
    // 接口拒绝的原因拦截器已提示，这里只兜非接口错误
    if (!e?.businessCode && !e?.response) ElMessage.error('权限保存失败')
  }
}

onMounted(async () => {
  await loadCatalog()
  try {
    const res = await api.get('/auth/permissions')
    roles.value = (res.data || []).map((g) => ({ id: g.id, name: g.name, status: g.status }))
  } catch (e) { /* interceptor */ }
  if (roles.value.length) selectRole(roles.value[0])
})
</script>

<style scoped>
.auth-manage { padding: 20px; }
.auth-layout { display: flex; gap: 20px; margin-top: 16px; }
.role-list { width: 200px; flex-shrink: 0; }
.role-item { display: flex; justify-content: space-between; align-items: center; padding: 12px; margin-bottom: 8px; border: 1px solid #ebeef5; border-radius: 6px; cursor: pointer; }
.role-item.active { border-color: #409eff; background: #ecf5ff; }
.role-name { font-weight: 600; }
.permission-tree { flex: 1; min-width: 0; overflow-x: auto; border: 1px solid #ebeef5; border-radius: 8px; padding: 16px; }
.tree-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
.tree-header h3 { margin: 0; font-size: 16px; }
.tree-node { display: flex; align-items: center; gap: 8px; }
.node-label { font-size: 14px; font-family: monospace; }
@media (max-width: 768px) {
  .auth-layout { flex-direction: column; gap: 12px; }
  .role-list { width: 100%; }
  .permission-tree { padding: 12px; }
}
</style>
