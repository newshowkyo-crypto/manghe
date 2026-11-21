const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R6-B03: 账号资料/资产/订单/提现/邀请/地址/认证/隐私/投诉/协议/设置验证
 * 覆盖 member 组全部端点
 */

const http = require('http');
const path = require('path');

const testConfig = require('../lib/test-config');
const API_URL = r13TestContext.apiUrl;

const results = {
  passed: 0,
  failed: 0,
  tests: [],
};

function test(name, condition, details = '') {
  if (condition) {
    results.passed++;
    results.tests.push({ name, status: 'PASS', details });
    console.log(`  ✓ ${name}`);
  } else {
    results.failed++;
    results.tests.push({ name, status: 'FAIL', details });
    console.log(`  ✗ ${name}: ${details}`);
  }
}

function request(method, urlPath, data = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath, API_URL);
    const options = {
      method,
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
    };

    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => {
        try {
          const json = JSON.parse(body);
          resolve({ status: res.statusCode, data: json });
        } catch (e) {
          resolve({ status: res.statusCode, data: body });
        }
      });
    });

    req.on('error', reject);
    if (data) {
      req.write(JSON.stringify(data));
    }
    req.end();
  });
}

async function login() {
  const res = await request('POST', '/api/login/account_login', {
    account: '18800000001',
    password: 'test123456',
  });
  if (res.data && res.data.data && res.data.data.token) {
    return res.data.data.token;
  }
  throw new Error('登录失败: ' + JSON.stringify(res.data));
}

// ==================== 账号资料 ====================
async function testProfile(token) {
  console.log('\n=== 账号资料 ===');
  
  // 1. 获取用户信息
  const infoRes = await request('GET', '/api/member/get_user_info', null, { Authorization: `Bearer ${token}` });
  test('用户信息: GET /api/member/get_user_info 返回200', infoRes.status === 200, `Status: ${infoRes.status}`);
  test('用户信息: 包含nickname', infoRes.data?.data?.nickname !== undefined, '缺少nickname字段');
  
  // 2. 修改用户信息
  const changeRes = await request('POST', '/api/member/change_info', {
    nickname: '测试用户_' + Date.now(),
    gender: 1,
  }, { Authorization: `Bearer ${token}` });
  test('修改信息: POST /api/member/change_info 返回200', changeRes.status === 200, `Status: ${changeRes.status}`);
  
  // 3. 安全信息
  const securityRes = await request('GET', '/api/member/security', null, { Authorization: `Bearer ${token}` });
  test('安全信息: GET /api/member/security 返回200', securityRes.status === 200, `Status: ${securityRes.status}`);
  
  // 4. 修改密码（错误原密码）
  const pwdRes = await request('POST', '/api/member/change_password', {
    old_password: 'wrong_password',
    new_password: 'newpassword123',
  }, { Authorization: `Bearer ${token}` });
  test('修改密码(错误): POST /api/member/change_password 返回400', pwdRes.status === 400 || pwdRes.data?.code === 400, `Status: ${pwdRes.status}`);
}

// ==================== 资产 ====================
async function testAssets(token) {
  console.log('\n=== 资产 ===');
  
  // 1. 余额
  const balanceRes = await request('GET', '/api/member/balance', null, { Authorization: `Bearer ${token}` });
  test('余额: GET /api/member/balance 返回200', balanceRes.status === 200, `Status: ${balanceRes.status}`);
  test('余额: 包含balance字段', balanceRes.data?.data?.balance !== undefined, '缺少balance字段');
  test('余额: 包含integral字段', balanceRes.data?.data?.integral !== undefined, '缺少integral字段');
  
  // 2. 资金记录
  const moneyLogRes = await request('GET', '/api/member/money_log?page=1&limit=20', null, { Authorization: `Bearer ${token}` });
  test('资金记录: GET /api/member/money_log 返回200', moneyLogRes.status === 200, `Status: ${moneyLogRes.status}`);
  
  // 3. 余额记录
  const balanceRecordsRes = await request('GET', '/api/member/balance_records?page=1&limit=20', null, { Authorization: `Bearer ${token}` });
  test('余额记录: GET /api/member/balance_records 返回200', balanceRecordsRes.status === 200, `Status: ${balanceRecordsRes.status}`);
  
  // 4. 每日金额
  const dayMoneyRes = await request('GET', '/api/member/get_day_money', null, { Authorization: `Bearer ${token}` });
  test('每日金额: GET /api/member/get_day_money 返回200', dayMoneyRes.status === 200, `Status: ${dayMoneyRes.status}`);
}

// ==================== 订单 ====================
async function testOrders(token) {
  console.log('\n=== 订单 ===');
  
  // 1. 盲盒订单列表
  const blindOrderRes = await request('GET', '/api/order/my_orders?page=1&limit=20', null, { Authorization: `Bearer ${token}` });
  test('盲盒订单: GET /api/order/my_orders 返回200', blindOrderRes.status === 200, `Status: ${blindOrderRes.status}`);
  
  // 2. 商品订单列表
  const goodsOrderRes = await request('GET', '/api/order/get_goods_order?page=1&limit=20', null, { Authorization: `Bearer ${token}` });
  test('商品订单: GET /api/order/get_goods_order 返回200', goodsOrderRes.status === 200, `Status: ${goodsOrderRes.status}`);
  
  // 3. 订单列表（扩展）
  const orderListRes = await request('GET', '/api/order/list?page=1&limit=20', null, { Authorization: `Bearer ${token}` });
  test('订单列表: GET /api/order/list 返回200', orderListRes.status === 200, `Status: ${orderListRes.status}`);
}

// ==================== 提现 ====================
async function testWithdrawal(token) {
  console.log('\n=== 提现 ===');
  
  // 1. 提现记录
  const logRes = await request('GET', '/api/member/withdrawal_log?page=1', null, { Authorization: `Bearer ${token}` });
  test('提现记录: GET /api/member/withdrawal_log 返回200', logRes.status === 200, `Status: ${logRes.status}`);
  
  // 2. 提现（金额无效）
  const invalidRes = await request('POST', '/api/member/withdrawal', {
    amount: -100,
  }, { Authorization: `Bearer ${token}` });
  test('提现(无效): POST /api/member/withdrawal 返回400', invalidRes.status === 400 || invalidRes.data?.code === 400, `Status: ${invalidRes.status}`);
  
  // 3. 提现（余额不足）
  const insufficientRes = await request('POST', '/api/member/withdrawal', {
    amount: 999999999,
  }, { Authorization: `Bearer ${token}` });
  test('提现(余额不足): POST /api/member/withdrawal 返回400', insufficientRes.status === 400 || insufficientRes.data?.code === 400, `Status: ${insufficientRes.status}`);
}

// ==================== 邀请 ====================
async function testInvite(token) {
  console.log('\n=== 邀请 ===');
  
  // 1. 邀请记录
  const recordRes = await request('GET', '/api/member/invite/record', null, { Authorization: `Bearer ${token}` });
  test('邀请记录: GET /api/member/invite/record 返回200', recordRes.status === 200, `Status: ${recordRes.status}`);
  
  // 2. 我的团队
  const teamRes = await request('GET', '/api/member/get_my_team?type=1&page=1', null, { Authorization: `Bearer ${token}` });
  test('我的团队: GET /api/member/get_my_team 返回200', teamRes.status === 200, `Status: ${teamRes.status}`);
  
  // 3. 分享
  const shareRes = await request('POST', '/api/member/share', {}, { Authorization: `Bearer ${token}` });
  test('分享: POST /api/member/share 返回200', shareRes.status === 200, `Status: ${shareRes.status}`);
  
  // 4. 绑定邀请码（无效）
  const bindRes = await request('POST', '/api/member/bind_invite_code', {
    invite_code: 'INVALID_CODE_12345',
  }, { Authorization: `Bearer ${token}` });
  test('绑定邀请码(无效): POST /api/member/bind_invite_code 返回404', bindRes.status === 404 || bindRes.data?.code === 404, `Status: ${bindRes.status}`);
}

// ==================== 地址 ====================
async function testAddress(token) {
  console.log('\n=== 地址 ===');
  
  // 1. 地址列表
  const listRes = await request('GET', '/api/member/my_address', null, { Authorization: `Bearer ${token}` });
  test('地址列表: GET /api/member/my_address 返回200', listRes.status === 200, `Status: ${listRes.status}`);
  test('地址列表: 返回数组', Array.isArray(listRes.data?.data), 'data不是数组');
  
  // 2. 创建地址
  const createRes = await request('POST', '/api/member/add_address', {
    name: '测试收货人',
    phone: '13800138000',
    province: '广东省',
    city: '深圳市',
    district: '南山区',
    detail: '测试地址详情',
    is_default: 0,
  }, { Authorization: `Bearer ${token}` });
  test('创建地址: POST /api/member/add_address 返回200', createRes.status === 200, `Status: ${createRes.status}`);
  
  let addressId = null;
  if (createRes.data?.data?.id) {
    addressId = createRes.data.data.id;
    
    // 3. 地址详情
    const detailRes = await request('GET', `/api/member/address/detail/${addressId}`, null, { Authorization: `Bearer ${token}` });
    test('地址详情: GET /api/member/address/detail/:id 返回200', detailRes.status === 200, `Status: ${detailRes.status}`);
    
    // 4. 编辑地址
    const editRes = await request('POST', '/api/member/edit_address', {
      id: addressId,
      name: '修改后的收货人',
      phone: '18800000001',
      province: '广东省',
      city: '深圳市',
      district: '福田区',
      detail: '修改后的地址详情',
      is_default: 1,
    }, { Authorization: `Bearer ${token}` });
    test('编辑地址: POST /api/member/edit_address 返回200', editRes.status === 200, `Status: ${editRes.status}`);
    
    // 5. 删除地址
    const deleteRes = await request('POST', '/api/member/delete_address', {
      id: addressId,
    }, { Authorization: `Bearer ${token}` });
    test('删除地址: POST /api/member/delete_address 返回200', deleteRes.status === 200, `Status: ${deleteRes.status}`);
  }
  
  // 6. 创建地址（缺少必填字段）
  const invalidRes = await request('POST', '/api/member/add_address', {
    name: '',
    phone: '',
    detail: '',
  }, { Authorization: `Bearer ${token}` });
  test('创建地址(无效): POST /api/member/add_address 返回400', invalidRes.status === 400 || invalidRes.data?.code === 400, `Status: ${invalidRes.status}`);
}

// ==================== 认证 ====================
async function testAuth(token) {
  console.log('\n=== 认证 ===');
  
  // 1. 认证状态
  const statusRes = await request('GET', '/api/member/auth_status', null, { Authorization: `Bearer ${token}` });
  test('认证状态: GET /api/member/auth_status 返回200', statusRes.status === 200, `Status: ${statusRes.status}`);
  test('认证状态: 包含is_real_name', statusRes.data?.data?.is_real_name !== undefined, '缺少is_real_name字段');
  
  // 2. 实名认证（未实现）
  const authRes = await request('POST', '/api/member/real_name_auth', {
    real_name: '测试',
    id_card: '123456789012345678',
  }, { Authorization: `Bearer ${token}` });
  test('实名认证: POST /api/member/real_name_auth 返回501', authRes.status === 501 || authRes.data?.code === 501, `Status: ${authRes.status}`);
}

// ==================== 隐私 ====================
async function testPrivacy(token) {
  console.log('\n=== 隐私 ===');
  
  // 1. 隐私中心
  const centerRes = await request('GET', '/api/member/privacy_center', null, { Authorization: `Bearer ${token}` });
  test('隐私中心: GET /api/member/privacy_center 返回200', centerRes.status === 200, `Status: ${centerRes.status}`);
  
  // 2. 更新隐私偏好
  const prefRes = await request('POST', '/api/member/update_privacy_preferences', {
    allow_data_collection: false,
  }, { Authorization: `Bearer ${token}` });
  test('隐私偏好: POST /api/member/update_privacy_preferences 返回200', prefRes.status === 200, `Status: ${prefRes.status}`);
  
  // 3. 申请账号删除
  const deleteRes = await request('POST', '/api/member/request_account_delete', {}, { Authorization: `Bearer ${token}` });
  test('账号删除: POST /api/member/request_account_delete 返回200', deleteRes.status === 200, `Status: ${deleteRes.status}`);
  
  // 4. 取消账号删除
  const cancelRes = await request('POST', '/api/member/cancel_account_delete', {}, { Authorization: `Bearer ${token}` });
  test('取消删除: POST /api/member/cancel_account_delete 返回200', cancelRes.status === 200, `Status: ${cancelRes.status}`);
  
  // 5. 申请数据导出
  const exportRes = await request('POST', '/api/member/request_data_export', {}, { Authorization: `Bearer ${token}` });
  test('数据导出: POST /api/member/request_data_export 返回200', exportRes.status === 200, `Status: ${exportRes.status}`);
}

// ==================== 投诉 ====================
async function testComplaint(token) {
  console.log('\n=== 投诉 ===');
  
  // 1. 投诉配置
  const configRes = await request('GET', '/api/complaint_api/get_complaint_config', null, { Authorization: `Bearer ${token}` });
  test('投诉配置: GET /api/complaint_api/get_complaint_config 返回200', configRes.status === 200, `Status: ${configRes.status}`);
  
  // 2. 投诉列表
  const listRes = await request('GET', '/api/complaint_api/my_list?page=1&limit=20', null, { Authorization: `Bearer ${token}` });
  test('投诉列表: GET /api/complaint_api/my_list 返回200', listRes.status === 200, `Status: ${listRes.status}`);
  
  // 3. 投诉订单列表
  const orderRes = await request('GET', '/api/complaint_api/order_list?page=1&limit=100', null, { Authorization: `Bearer ${token}` });
  test('投诉订单: GET /api/complaint_api/order_list 返回200', orderRes.status === 200, `Status: ${orderRes.status}`);
}

// ==================== 协议 ====================
async function testAgreement(token) {
  console.log('\n=== 协议 ===');
  
  // 1. 获取协议
  const agreementRes = await request('GET', '/api/common/get_agreement?name=delivery_rule');
  test('协议: GET /api/common/get_agreement 返回200', agreementRes.status === 200, `Status: ${agreementRes.status}`);
}

// ==================== 设置 ====================
async function testSettings(token) {
  console.log('\n=== 设置 ===');
  
  // 1. 消息列表
  const messageRes = await request('GET', '/api/member/message/list?page=1&limit=20', null, { Authorization: `Bearer ${token}` });
  test('消息列表: GET /api/member/message/list 返回200', messageRes.status === 200, `Status: ${messageRes.status}`);
  
  // 2. 消息已读
  const readRes = await request('POST', '/api/member/message/read', { id: 1 }, { Authorization: `Bearer ${token}` });
  test('消息已读: POST /api/member/message/read 返回200', readRes.status === 200, `Status: ${readRes.status}`);
  
  // 3. 全部已读
  const readAllRes = await request('POST', '/api/member/message/read_all', {}, { Authorization: `Bearer ${token}` });
  test('全部已读: POST /api/member/message/read_all 返回200', readAllRes.status === 200, `Status: ${readAllRes.status}`);
  
  // 4. 清除消息
  const clearRes = await request('POST', '/api/member/message/clear_all', {}, { Authorization: `Bearer ${token}` });
  test('清除消息: POST /api/member/message/clear_all 返回200', clearRes.status === 200, `Status: ${clearRes.status}`);
}

// ==================== 主函数 ====================
async function main() {
  console.log('========================================');
  console.log('R6-B03: 账号资料/资产/订单/提现/邀请/地址/认证/隐私/投诉/协议/设置验证');
  console.log('========================================');
  console.log(`API URL: ${API_URL}`);
  console.log(`时间: ${new Date().toISOString()}`);

  let token;
  try {
    token = await login();
    console.log('✓ 登录成功');
  } catch (e) {
    console.error('✗ 登录失败:', e.message);
    process.exit(1);
  }

  try { await testProfile(token); } catch (e) { console.error('账号资料错误:', e.message); }
  try { await testAssets(token); } catch (e) { console.error('资产错误:', e.message); }
  try { await testOrders(token); } catch (e) { console.error('订单错误:', e.message); }
  try { await testWithdrawal(token); } catch (e) { console.error('提现错误:', e.message); }
  try { await testInvite(token); } catch (e) { console.error('邀请错误:', e.message); }
  try { await testAddress(token); } catch (e) { console.error('地址错误:', e.message); }
  try { await testAuth(token); } catch (e) { console.error('认证错误:', e.message); }
  try { await testPrivacy(token); } catch (e) { console.error('隐私错误:', e.message); }
  try { await testComplaint(token); } catch (e) { console.error('投诉错误:', e.message); }
  try { await testAgreement(token); } catch (e) { console.error('协议错误:', e.message); }
  try { await testSettings(token); } catch (e) { console.error('设置错误:', e.message); }

  // 汇总
  console.log('\n========================================');
  console.log('测试汇总');
  console.log('========================================');
  console.log(`总计: ${results.passed + results.failed}`);
  console.log(`通过: ${results.passed}`);
  console.log(`失败: ${results.failed}`);
  console.log(`通过率: ${((results.passed / (results.passed + results.failed)) * 100).toFixed(1)}%`);

  // 保存结果
  const fs = require('fs');
  const evidenceDir = r13ScriptEvidenceDir;
  if (!fs.existsSync(evidenceDir)) {
    fs.mkdirSync(evidenceDir, { recursive: true });
  }

  const evidence = {
    timestamp: new Date().toISOString(),
    apiUrl: API_URL,
    summary: {
      total: results.passed + results.failed,
      passed: results.passed,
      failed: results.failed,
      passRate: ((results.passed / (results.passed + results.failed)) * 100).toFixed(1) + '%',
    },
    allTests: results.tests,
  };

  const evidencePath = path.join(evidenceDir, 'R6_B03_ACCOUNT_EVIDENCE.json');
  fs.writeFileSync(evidencePath, JSON.stringify(evidence, null, 2), 'utf-8');
  console.log(`\n证据已保存: ${evidencePath}`);

  process.exit(results.failed > 0 ? 1 : 0);
}

main().catch(e => {
  console.error('验证脚本错误:', e);
  process.exit(1);
});
