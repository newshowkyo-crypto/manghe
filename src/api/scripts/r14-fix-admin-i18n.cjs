#!/usr/bin/env node
/**
 * 批量替换 Admin 源码中的硬编码中文
 * 针对 pages.js 和其他视图文件
 */

const fs = require('fs');
const path = require('path');

const adminSrcDir = path.resolve(__dirname, '../../admin/src');

// 通用替换映射
const commonReplacements = [
  // 通用 UI
  ['刷新', 'Refresh'],
  ['搜索', 'Search'],
  ['重置', 'Reset'],
  ['新增', 'Add'],
  ['编辑', 'Edit'],
  ['删除', 'Delete'],
  ['导出', 'Export'],
  ['保存', 'Save'],
  ['取消', 'Cancel'],
  ['确定', 'Confirm'],
  ['确认', 'Confirm'],
  ['关闭', 'Close'],
  ['启用', 'Enabled'],
  ['禁用', 'Disabled'],
  ['状态', 'Status'],
  ['名称', 'Name'],
  ['类型', 'Type'],
  ['价格', 'Price'],
  ['库存', 'Stock'],
  ['排序', 'Sort'],
  ['创建时间', 'Created At'],
  ['更新时间', 'Updated At'],
  ['操作', 'Actions'],
  ['备注', 'Remark'],
  ['描述', 'Description'],
  ['图片', 'Image'],
  ['上传图片', 'Upload Image'],
  ['加载失败，请刷新重试', 'Load failed, please refresh and retry'],
  ['加载失败，请检查权限或重试', 'Load failed, please check permissions or retry'],
  ['暂无数据可导出', 'No data to export'],
  ['删除成功', 'Delete successful'],
  ['删除失败', 'Delete failed'],
  ['更新成功', 'Update successful'],
  ['创建成功', 'Create successful'],
  ['操作失败', 'Operation failed'],
  ['导出成功', 'Export successful'],
  ['导出失败', 'Export failed'],
  ['上传失败，使用本地预览', 'Upload failed, using local preview'],
  ['确认删除该记录？', 'Confirm delete this record?'],
  ['确认删除选中的', 'Confirm delete'],
  ['条记录？', 'selected records?'],
  ['请输入', 'Enter '],
  ['请选择', 'Select '],
  ['共', 'Total'],
  ['条', 'items'],
  // 页面标题
  ['管理首页', 'Dashboard'],
  ['客户列表', 'Customer List'],
  ['标签看板', 'Tag Dashboard'],
  ['提现列表', 'Withdrawal List'],
  ['投诉与售后', 'Complaints & After-sales'],
  ['风控数据大屏', 'Risk Control Dashboard'],
  ['平台出赏总览', 'Platform Statistics'],
  ['用户金额汇总', 'User Balance Summary'],
  ['后台权限管理', 'Permission Management'],
  ['盲盒商品管理', 'Blind Box Goods Management'],
  ['盲盒列表', 'Blind Box List'],
  ['基础信息', 'Basic Info'],
  ['APP 信息', 'APP Info'],
  ['APP名称', 'APP Name'],
  ['APP英文名称', 'APP English Name'],
  // 表格列
  ['手机号', 'Phone'],
  ['昵称', 'Nickname'],
  ['余额', 'Balance'],
  ['用户ID', 'User ID'],
  ['金额', 'Amount'],
  ['日期', 'Date'],
  ['盲盒数', 'Blind Boxes'],
  ['订单数', 'Orders'],
  ['总金额', 'Total Amount'],
  ['总充值', 'Total Recharge'],
  ['总抽奖', 'Total Draw'],
  ['用户数', 'User Count'],
  ['颜色', 'Color'],
  ['标签名', 'Tag Name'],
  ['总标签数', 'Total Tags'],
  ['级别', 'Level'],
  ['预警名称', 'Alert Name'],
  ['低', 'Low'],
  ['中', 'Medium'],
  ['高', 'High'],
  ['今日订单', 'Today Orders'],
  ['今日收入', 'Today Revenue'],
  ['注册用户', 'Registered Users'],
  ['在线盲盒', 'Online Blind Boxes'],
  // 权限
  ['权限', 'Permissions'],
  ['角色', 'Role'],
  ['敏感', 'Sensitive'],
  ['请选择角色', 'Please select a role'],
];

// 处理单个文件
function processFile(filePath) {
  let content = fs.readFileSync(filePath, 'utf8');
  let changed = false;
  
  for (const [oldStr, newStr] of commonReplacements) {
    const regex = new RegExp(oldStr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
    if (regex.test(content)) {
      content = content.replace(regex, newStr);
      changed = true;
    }
  }
  
  if (changed) {
    fs.writeFileSync(filePath, content);
    console.log('Updated: ' + filePath.replace(adminSrcDir, ''));
  }
}

// 递归处理目录
function processDir(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      processDir(fullPath);
    } else if (/\.(vue|js|ts)$/.test(entry.name)) {
      processFile(fullPath);
    }
  }
}

console.log('Processing Admin source files...');
processDir(adminSrcDir);
console.log('Done.');
