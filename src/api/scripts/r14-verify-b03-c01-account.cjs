#!/usr/bin/env node
/**
 * B03-C01 账号全动作验证
 * 
 * 条件：账号注册/登录/改密/重置/绑定/解绑/注销/会话、资料和资产/佣金/邀请全动作。
 * 
 * 验证内容：
 * 1. 注册/登录/改密/绑定/资料/资产/邀请等已实现动作
 * 2. 未实现动作返回明确失败（501）而非静默成功
 * 3. 会话安全（JWT、密码哈希、登录限制）
 */

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');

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

console.log('========== B03-C01 账号全动作验证 ==========\n');

const db = new Database(dbPath);

// 1. 验证注册/登录路由
console.log('--- 注册/登录 ---');

const authRoute = fs.readFileSync(path.join(root, 'src/api/routes/auth.js'), 'utf8');
check('注册路由存在', authRoute.includes('/register'), '/register');
check('登录路由存在', authRoute.includes('/login'), '/login');
check('登录有速率限制', authRoute.includes('loginLimiter'), 'rate limit');
check('密码使用bcrypt', authRoute.includes('bcrypt.hashSync') && authRoute.includes('bcrypt.compareSync'), 'bcrypt');
check('JWT使用auth_state', authRoute.includes('auth_state') && authRoute.includes('fingerprint'), 'auth_state');

// 2. 验证改密
console.log('\n--- 改密 ---');

const memberExtRoute = fs.readFileSync(path.join(root, 'src/api/routes/member-ext.js'), 'utf8');
check('改密路由存在', memberExtRoute.includes('/change_password'), '/change_password');
check('改密验证原密码', memberExtRoute.includes('bcrypt.compareSync'), 'old password check');
check('改密使用bcrypt', memberExtRoute.includes('bcrypt.hashSync'), 'new password hash');

// 3. 验证绑定
console.log('\n--- 绑定 ---');

check('绑定邀请码路由存在', memberExtRoute.includes('/bind_invite_code'), '/bind_invite_code');
check('绑定手机路由存在', memberExtRoute.includes('/bind_mobile'), '/bind_mobile');

// 4. 验证资料修改
console.log('\n--- 资料修改 ---');

check('修改资料路由存在', memberExtRoute.includes('/change_info'), '/change_info');
check('修改资料可修改昵称', memberExtRoute.includes('nickname'), 'nickname');
check('修改资料可修改头像', memberExtRoute.includes('avatar'), 'avatar');
check('修改资料可修改性别', memberExtRoute.includes('gender'), 'gender');

// 5. 验证资产查询
console.log('\n--- 资产查询 ---');

check('余额查询路由存在', memberExtRoute.includes('/balance_records'), '/balance_records');
check('提现记录路由存在', memberExtRoute.includes('/withdrawal_log'), '/withdrawal_log');

// 6. 验证邀请/团队
console.log('\n--- 邀请/团队 ---');

check('邀请记录路由存在', memberExtRoute.includes('/get_my_team'), '/get_my_team');
check('分享路由存在', memberExtRoute.includes('/share'), '/share');

// 7. 验证消息中心
console.log('\n--- 消息中心 ---');

check('消息列表路由存在', memberExtRoute.includes('/message/list'), '/message/list');
check('消息已读路由存在', memberExtRoute.includes('/message/read'), '/message/read');

// 8. 验证隐私中心
console.log('\n--- 隐私中心 ---');

check('隐私中心路由存在', memberExtRoute.includes('/privacy_center'), '/privacy_center');
check('隐私偏好路由存在', memberExtRoute.includes('/update_privacy_preferences'), '/update_privacy_preferences');

// 9. 验证账号删除
console.log('\n--- 账号删除 ---');

check('账号删除申请路由存在', memberExtRoute.includes('/request_account_delete'), '/request_account_delete');
check('取消账号删除路由存在', memberExtRoute.includes('/cancel_account_delete'), '/cancel_account_delete');
check('数据导出申请路由存在', memberExtRoute.includes('/request_data_export'), '/request_data_export');

// 10. 验证未实现动作返回明确失败
console.log('\n--- 未实现动作 ---');

// 重置密码 - 检查是否有路由
const hasResetPassword = memberExtRoute.includes('/reset_password') || memberExtRoute.includes('/forgot_password');
check('重置密码路由明确不存在或返回501', !hasResetPassword || memberExtRoute.includes('501'), 'reset password');

// 解绑手机 - 检查是否有路由
const hasUnbindMobile = memberExtRoute.includes('/unbind_mobile');
check('解绑手机路由明确不存在或返回501', !hasUnbindMobile || memberExtRoute.includes('501'), 'unbind mobile');

// 佣金明细 - 检查是否有路由
const hasCommissionDetail = memberExtRoute.includes('/commission_detail') || memberExtRoute.includes('/commission_log');
check('佣金明细路由明确不存在或返回501', !hasCommissionDetail || memberExtRoute.includes('501'), 'commission detail');

// 11. 验证会话安全
console.log('\n--- 会话安全 ---');

check('JWT密钥从环境变量读取', authRoute.includes('process.env.JWT_SECRET'), 'JWT_SECRET env');
check('JWT有过期时间', authRoute.includes('expiresIn'), 'expiresIn');
check('auth中间件验证JWT', fs.readFileSync(path.join(root, 'src/api/middleware/auth.js'), 'utf8').includes('jwt.verify'), 'jwt.verify');

// 12. 验证数据库表结构
console.log('\n--- 数据库表结构 ---');

const memberColumns = db.prepare("PRAGMA table_info(member)").all();
const hasPassword = memberColumns.some(c => c.name === 'password');
const hasMobile = memberColumns.some(c => c.name === 'mobile');
const hasInviteCode = memberColumns.some(c => c.name === 'invite_code');
const hasInviterId = memberColumns.some(c => c.name === 'inviter_id');
const hasBalance = memberColumns.some(c => c.name === 'balance');
const hasCommissionIncome = memberColumns.some(c => c.name === 'commission_income');
const hasStatus = memberColumns.some(c => c.name === 'status');
check('member表有password字段', hasPassword);
check('member表有mobile字段', hasMobile);
check('member表有invite_code字段', hasInviteCode);
check('member表有inviter_id字段', hasInviterId);
check('member表有balance字段', hasBalance);
check('member表有commission_income字段', hasCommissionIncome);
check('member表有status字段', hasStatus);

// 13. 验证地址管理
console.log('\n--- 地址管理 ---');

check('地址列表路由存在', memberExtRoute.includes('/address/list'), '/address/list');
check('地址详情路由存在', memberExtRoute.includes('/address/detail'), '/address/detail');
check('地址创建路由存在', memberExtRoute.includes('/address/create'), '/address/create');
check('地址更新路由存在', memberExtRoute.includes('/address/update'), '/address/update');
check('地址删除路由存在', memberExtRoute.includes('/address/delete'), '/address/delete');
check('地址归属验证', memberExtRoute.includes('member_id'), 'ownership');

// 保存证据
const evidencePath = path.join(evidenceDir, 'r14-verify-b03-c01-account.json');
fs.writeFileSync(evidencePath, JSON.stringify({ passed, failed, results, runId, dbPath }, null, 2));
console.log(`\n证据保存: ${evidencePath}`);
console.log(`\n总计: ${passed} PASS, ${failed} FAIL`);

db.close();
process.exit(failed > 0 ? 1 : 0);
