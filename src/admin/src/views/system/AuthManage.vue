<template>
  <div class="auth-manage">
    <h2>Permission Management</h2>
    <div class="auth-layout">
      <div class="role-list">
        <div class="role-item" v-for="role in roles" :key="role.id" :class="{ active: currentRole?.id === role.id }" @click="selectRole(role)">
          <span class="role-name">{{ role.name }}</span>
          <el-tag size="small" :type="role.status === 1 ? 'success' : 'danger'">{{ role.status === 1 ? 'Enabled' : 'Disabled' }}</el-tag>
        </div>
      </div>
      <div class="permission-tree">
        <div class="tree-header">
          <h3>{{ currentRole?.name || 'Select Role' }} Permissions</h3>
          <el-button type="primary" @click="savePermissions" :disabled="!currentRole">Save</el-button>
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
              <el-tag v-if="data.type === 'sensitive'" size="small" type="danger">Sensitive</el-tag>
              <el-tag v-if="data.type === 'readonly'" size="small" type="warning">Read-only</el-tag>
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

const roles = ref([
  { id: 1, name: 'SuperAdmin', status: 1 },
  { id: 2, name: 'Admin', status: 1 },
  { id: 3, name: 'Edit', status: 1 },
  { id: 4, name: 'Viewer', status: 1 },
])
const currentRole = ref(null)
const treeRef = ref(null)
const checkedKeys = ref([])

const permissionTree = ref([
  { id: 'dashboard', label: 'Dashboard', children: [
    { id: 'dashboard:view', label: 'ViewHome' },
  ]},
  { id: 'box', label: 'Blind BoxManagement', children: [
    { id: 'box:list', label: 'Blind Box List' },
    { id: 'box:goods', label: 'Blind BoxProduct' },
    { id: 'box:order', label: 'Blind BoxOrder' },
    { id: 'box:create', label: 'CreateBlind Box' },
    { id: 'box:edit', label: 'EditBlind Box' },
    { id: 'box:delete', label: 'DeleteBlind Box' },
  ]},
  { id: 'member', label: 'CustomerManagement', children: [
    { id: 'member:list', label: 'Customer List' },
    { id: 'member:edit', label: 'EditCustomer' },
    { id: 'member:money_log', label: 'FundsRecords', type: 'readonly' },
    { id: 'member:withdrawal', label: 'WithdrawalManagement' },
  ]},
  { id: 'config', label: 'SystemSettings', children: [
    { id: 'config:view', label: 'ViewConfiguration' },
    { id: 'config:edit', label: 'EditConfiguration' },
    { id: 'config:admin', label: 'AdminManagement' },
    { id: 'config:admin_log', label: 'BackendLog', type: 'readonly' },
  ]},
  { id: 'compliance', label: 'Compliance', children: [
    { id: 'compliance:probability', label: 'ProbabilityVersion' },
    { id: 'compliance:draw_audit', label: 'DrawAudit', type: 'readonly' },
  ]},
  { id: 'risk', label: 'Risk Control', children: [
    { id: 'risk:dashboard', label: 'Risk ControlDashboard' },
    { id: 'risk:settings', label: 'Risk ControlSettings' },
    { id: 'risk:logs', label: 'InterceptLog', type: 'readonly' },
  ]},
])

const selectRole = (role) => {
  currentRole.value = role
  loadPermissions(role)
}

const loadPermissions = async (role) => {
  try {
    const res = await api.get(`/auth/permissions/${role.id}`)
    if (res.code === 0) {
      checkedKeys.value = res.data || []
    }
  } catch (e) {
    // 默认Permissions
    checkedKeys.value = role.id === 1 ? permissionTree.value.flatMap(p => p.children?.map(c => c.id) || []) : []
  }
}

const handleCheck = () => {
  // tree check event
}

const savePermissions = async () => {
  if (!treeRef.value) return
  const checked = treeRef.value.getCheckedKeys()
  const halfChecked = treeRef.value.getHalfCheckedKeys()
  try {
    await api.post('/auth/permissions', {
      role_id: currentRole.value.id,
      permissions: [...checked, ...halfChecked]
    })
    ElMessage.success('PermissionsSaveSuccess')
  } catch (e) {
    ElMessage.error('SaveFailed: ' + e.message)
  }
}

onMounted(() => {
  selectRole(roles.value[0])
})
</script>

<style scoped>
.auth-manage { padding: 20px; }
.auth-layout { display: flex; gap: 20px; margin-top: 16px; }
.role-list { width: 200px; flex-shrink: 0; }
.role-item { display: flex; justify-content: space-between; align-items: center; padding: 12px; margin-bottom: 8px; border: 1px solid #ebeef5; border-radius: 6px; cursor: pointer; }
.role-item.active { border-color: #409eff; background: #ecf5ff; }
.role-name { font-weight: 600; }
.permission-tree { flex: 1; border: 1px solid #ebeef5; border-radius: 8px; padding: 16px; }
.tree-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
.tree-header h3 { margin: 0; font-size: 16px; }
.tree-node { display: flex; align-items: center; gap: 8px; }
.node-label { font-size: 14px; }
</style>
