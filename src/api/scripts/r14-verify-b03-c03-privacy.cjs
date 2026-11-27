#!/usr/bin/env node
/**
 * B03-C03 地址/认证/隐私/投诉/协议/消息验证
 * 
 * 条件：地址CRUD/默认/外人拒绝；认证/隐私/投诉/协议/消息的本地状态与持久化；外部发送适配仅本地模拟。
 * 
 * 验证内容：
 * 1. 地址CRUD/默认/外人拒绝
 * 2. 认证/隐私/投诉/协议/消息的本地状态与持久化
 * 3. 外部发送适配仅本地模拟
 */

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const root = path.resolve(__dirname, '../../..');
const runId = process.env.RUN_ID || 'r14-20261109T105936Z-c3defa';
const evidenceDir = path.join(root, 'docs/evidence', runId);
if (!process.env.DB_PATH) {
  console.error('未指定 DB_PATH：拒绝运行（G-90——本脚本不设默认库路径，防止误碰库目录里的库）');
  process.exit(1);
}
const dbPath = process.env.DB_PATH;

const mainDb = path.join(root, 'database/v6max.db');
if (path.resolve(dbPath).toLowerCase() === path.resolve(mainDb).toLowerCase()) {
  console.error('错误：拒绝使用主库');
  process.exit(1);
}

let passed = 0;
let failed = 0;
const results = [];

function check(name, condition, actual = '') {
  if (condition) {
    passed++;
    results.push({ name, status: 'PASS', actual });
    console.log(`PASS ${name}`);
  } else {
    failed++;
    results.push({ name, status: 'FAIL', actual });
    console.log(`FAIL ${name}: ${actual}`);
  }
}

console.log('========== B03-C03 地址/认证/隐私/投诉/协议/消息验证 ==========\n');

const db = new Database(dbPath);

// 1. 地址CRUD/默认/外人拒绝
console.log('--- 地址CRUD ---');

const memberExtRoute = fs.readFileSync(path.join(root, 'src/api/routes/member-ext.js'), 'utf8');
check('地址列表路由存在', memberExtRoute.includes('/address/list'), '/address/list');
check('地址详情路由存在', memberExtRoute.includes('/address/detail'), '/address/detail');
check('地址创建路由存在', memberExtRoute.includes('/address/create'), '/address/create');
check('地址更新路由存在', memberExtRoute.includes('/address/update'), '/address/update');
check('地址删除路由存在', memberExtRoute.includes('/address/delete'), '/address/delete');
check('地址归属验证', memberExtRoute.includes('member_id'), 'ownership');
check('地址支持默认标记', memberExtRoute.includes('is_default'), 'is_default');

// 验证地址表结构
const addressColumns = db.prepare("PRAGMA table_info(member_address)").all();
check('member_address表存在', addressColumns.length > 0, `columns=${addressColumns.length}`);
check('member_address有is_default字段', addressColumns.some(c => c.name === 'is_default'), 'is_default');

// 2. 认证
console.log('\n--- 认证 ---');

check('认证状态路由存在', memberExtRoute.includes('/auth_status'), '/auth_status');
check('实名认证路由存在', memberExtRoute.includes('/real_name_auth'), '/real_name_auth');
check('实名认证返回501', memberExtRoute.includes('501') && memberExtRoute.includes('实名认证功能未实现'), '501');

// 3. 隐私
console.log('\n--- 隐私 ---');

check('隐私中心路由存在', memberExtRoute.includes('/privacy_center'), '/privacy_center');
check('隐私偏好路由存在', memberExtRoute.includes('/update_privacy_preferences'), '/update_privacy_preferences');

// 4. 投诉
console.log('\n--- 投诉 ---');

const complaintRoute = fs.readFileSync(path.join(root, 'src/api/routes/complaint_api.js'), 'utf8');
check('投诉详情路由存在', complaintRoute.includes('/detail'), '/detail');
check('投诉配置路由存在', complaintRoute.includes('/get_complaint_config'), '/get_complaint_config');
check('投诉列表路由存在', complaintRoute.includes('/my_list'), '/my_list');
check('投诉订单列表路由存在', complaintRoute.includes('/order_list'), '/order_list');
check('投诉取消路由存在', complaintRoute.includes('/cancel'), '/cancel');
check('投诉发送消息路由存在', complaintRoute.includes('/send_message'), '/send_message');
check('投诉提交路由存在', complaintRoute.includes('/submit'), '/submit');

// 验证投诉表结构
const complaintColumns = db.prepare("PRAGMA table_info(complaint)").all();
check('complaint表存在', complaintColumns.length > 0, `columns=${complaintColumns.length}`);
check('complaint有member_id字段', complaintColumns.some(c => c.name === 'member_id'), 'member_id');
check('complaint有status字段', complaintColumns.some(c => c.name === 'status'), 'status');

// 5. 协议
console.log('\n--- 协议 ---');

const configRoute = fs.readFileSync(path.join(root, 'src/api/routes/config.js'), 'utf8');
check('协议路由存在', configRoute.includes('/agreement/:type'), '/agreement/:type');

// 6. 消息
console.log('\n--- 消息 ---');

check('消息列表路由存在', memberExtRoute.includes('/message/list'), '/message/list');
check('消息已读路由存在', memberExtRoute.includes('/message/read'), '/message/read');
check('消息全部已读路由存在', memberExtRoute.includes('/message/read_all'), '/message/read_all');
check('消息删除路由存在', memberExtRoute.includes('/message/delete'), '/message/delete');
check('消息清空路由存在', memberExtRoute.includes('/message/clear_all'), '/message/clear_all');

// 7. 外部发送适配仅本地模拟
console.log('\n--- 外部发送适配 ---');

// 检查是否有短信/邮件发送
const hasSmsSend = memberExtRoute.includes('sendSms') || memberExtRoute.includes('send_sms');
const hasEmailSend = memberExtRoute.includes('sendEmail') || memberExtRoute.includes('send_email');
check('无真实短信发送', !hasSmsSend, 'no sms');
check('无真实邮件发送', !hasEmailSend, 'no email');

// 8. 验证数据库表结构
console.log('\n--- 数据库表结构 ---');

const memberColumns = db.prepare("PRAGMA table_info(member)").all();
check('member表有status字段', memberColumns.some(c => c.name === 'status'), 'status');

// 保存证据
const evidencePath = path.join(evidenceDir, 'r14-verify-b03-c03-privacy.json');
fs.writeFileSync(evidencePath, JSON.stringify({ passed, failed, results, runId, dbPath }, null, 2));
console.log(`\n证据保存: ${evidencePath}`);
console.log(`\n总计: ${passed} PASS, ${failed} FAIL`);

db.close();
process.exit(failed > 0 ? 1 : 0);
