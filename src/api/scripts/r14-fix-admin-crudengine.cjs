#!/usr/bin/env node
/**
 * 批量替换 Admin CrudEngine.vue 中的硬编码中文
 */

const fs = require('fs');
const path = require('path');

const filePath = path.resolve(__dirname, '../../admin/src/components/CrudEngine.vue');
let content = fs.readFileSync(filePath, 'utf8');

const replacements = [
  // 注释
  ['<!-- 筛选区 -->', '<!-- Filter Area -->'],
  ['<!-- 操作栏 -->', '<!-- Toolbar -->'],
  ['<!-- 表格 -->', '<!-- Table -->'],
  ['<!-- 分页 -->', '<!-- Pagination -->'],
  ['<!-- 新增/编辑弹窗 -->', '<!-- Add/Edit Dialog -->'],
  // placeholder
  [":placeholder=\"'请输入' + f.label\"", ":placeholder=\"'Enter ' + f.label\""],
  [":placeholder=\"'请选择' + f.label\"", ":placeholder=\"'Select ' + f.label\""],
  // 按钮
  ['<el-icon><Search /></el-icon>搜索', '<el-icon><Search /></el-icon>Search'],
  ['<el-icon><Refresh /></el-icon>重置', '<el-icon><Refresh /></el-icon>Reset'],
  ['<el-icon><Plus /></el-icon>新增', '<el-icon><Plus /></el-icon>Add'],
  ['<el-icon><Delete /></el-icon>批量删除', '<el-icon><Delete /></el-icon>Batch Delete'],
  ['<el-icon><Download /></el-icon>导出', '<el-icon><Download /></el-icon>Export'],
  ['<el-icon><Edit /></el-icon>编辑', '<el-icon><Edit /></el-icon>Edit'],
  ['<el-icon><Delete /></el-icon>删除', '<el-icon><Delete /></el-icon>Delete'],
  ['<el-button v-else>上传图片</el-button>', '<el-button v-else>Upload Image</el-button>'],
  // 表格
  ["{{ row[f.prop] ? '启用' : '禁用' }}", "{{ row[f.prop] ? 'Enabled' : 'Disabled' }}"],
  ['label="操作"', 'label="Actions"'],
  // 分页
  ['共 {{ total }} 条', 'Total {{ total }} items'],
  // 弹窗
  ['<el-button @click="dialogVisible = false">取消</el-button>', '<el-button @click="dialogVisible = false">Cancel</el-button>'],
  ['<el-button type="primary" @click="handleSubmit" :loading="submitting">确定</el-button>', '<el-button type="primary" @click="handleSubmit" :loading="submitting">Confirm</el-button>'],
  // 表单验证
  ["message: '请输入' + f.label", "message: 'Enter ' + f.label"],
  // 函数
  ["return value ? '启用' : '禁用'", "return value ? 'Enabled' : 'Disabled'"],
  ["dialogTitle.value = '新增'", "dialogTitle.value = 'Add'"],
  ["dialogTitle.value = '编辑'", "dialogTitle.value = 'Edit'"],
  // 消息
  ["ElMessage.success('删除成功')", "ElMessage.success('Delete successful')"],
  ["ElMessage.error('删除失败')", "ElMessage.error('Delete failed')"],
  ["ElMessage.success('更新成功')", "ElMessage.success('Update successful')"],
  ["ElMessage.success('创建成功')", "ElMessage.success('Create successful')"],
  ["ElMessage.error('操作失败')", "ElMessage.error('Operation failed')"],
  ["ElMessage.warning('暂无数据可导出')", "ElMessage.warning('No data to export')"],
  ["ElMessage.success('导出成功')", "ElMessage.success('Export successful')"],
  ["ElMessage.error('导出失败')", "ElMessage.error('Export failed')"],
  ["ElMessage.warning('上传失败，使用本地预览')", "ElMessage.warning('Upload failed, using local preview')"],
  // 确认框
  ["ElMessageBox.confirm('确认删除该记录？', '提示', { type: 'warning' })", "ElMessageBox.confirm('Confirm delete this record?', 'Confirm', { type: 'warning' })"],
  ["ElMessageBox.confirm(`确认删除选中的 ${selected.value.length} 条记录？`, '提示', { type: 'warning' })", "ElMessageBox.confirm(`Confirm delete ${selected.value.length} selected records?`, 'Confirm', { type: 'warning' })"],
];

for (const [oldStr, newStr] of replacements) {
  const regex = new RegExp(oldStr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
  content = content.replace(regex, newStr);
}

fs.writeFileSync(filePath, content);
console.log('CrudEngine.vue updated');
