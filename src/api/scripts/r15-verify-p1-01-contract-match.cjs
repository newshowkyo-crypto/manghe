#!/usr/bin/env node
/**
 * R15-P1-01 原GET愿望卡/碰撞/队列契约匹配验证
 *
 * 验证原站契约端点：
 * 1. GET /api/blind_box/get_pair_match_accumulate_info (需鉴权)
 * 2. GET /api/blind_box/get_pair_match_box_goods (需鉴权)
 * 3. GET /api/blind_box/box_match_guarantee_goods
 * 4. GET /api/blind_box/choose_wish_goods (需鉴权)
 * 5. GET /api/blind_box/pair_box_collision (需鉴权)
 * 6. GET /api/blind_box/open_wish_card (需鉴权)
 * 7. GET /api/blind_box/get_challengers_count
 * 8. GET /api/lord_record/list
 * 9. GET /api/Rank/get_rank_info
 * 10. GET /api/member/get_my_card (需鉴权)
 */


// R15-P0-04: 动态解析活跃 run，禁止硬编码旧 run/端口
const RUN_ID = (() => { const fs = require('fs'), path = require('path'); return JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../docs/catpaw-r15-package/CURRENT_RUN.json'), 'utf8')).run_id; })();
const __r15run = (() => {
  const fs = require('fs'), path = require('path');
  const p = path.resolve(__dirname, '../../../docs/catpaw-r15-package/CURRENT_RUN.json');
  if (!fs.existsSync(p)) return { run_id: 'adhoc', ports: {} }; // CURRENT_RUN.json 已不在仓库
  const c = JSON.parse(fs.readFileSync(p, 'utf8'));
  if (c.status === 'FRESH_RUN_REQUIRED') throw new Error('FRESH_RUN_REQUIRED: 需先 prepare_run.py');
  return c;
})();

const http = require('http');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');

const API_BASE = 'http://127.0.0.1:' + (__r15run.ports?.api || 3650);

function request(method, path, body, token) {
  return new Promise((resolve, reject) => {
    const url = new URL(API_BASE + path);
    const options = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method,
      headers: { 'Content-Type': 'application/json' }
    };
    if (token) options.headers['Authorization'] = `Bearer ${token}`;
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(data) }); }
        catch (e) { resolve({ status: res.statusCode, body: data }); }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function registerAndLogin(mobile, password) {
  const regRes = await request('POST', '/api/auth/register', { mobile, password });
  const loginRes = await request('POST', '/api/auth/login', { mobile, password });
  if (loginRes.body.code !== 200) throw new Error(`Login failed: ${loginRes.body.msg}`);
  return { token: loginRes.body.data.token, memberId: loginRes.body.data.user.id };
}

async function main() {
  console.log('========== R15-P1-01 原GET愿望卡/碰撞/队列契约匹配 ==========\n');
  
  const passed = [];
  const failed = [];
  
  function record(name, condition, actual = '') {
    if (condition) { passed.push(name); console.log(`PASS ${name}`); }
    else { failed.push(name); console.log(`FAIL ${name}: ${actual}`); }
  }
  
  // 1. 创建测试会员
  const suffix = Date.now().toString().slice(-8);
  const member = await registerAndLogin(`135${suffix}`, 'Test@123456');
  record('会员注册登录', !!member.token);
  
  // 2. 未鉴权访问 get_pair_match_accumulate_info → 401
  const noAuthAcc = await request('GET', '/api/blind_box/get_pair_match_accumulate_info?box_id=49');
  record('未鉴权访问累积信息被拒绝', noAuthAcc.body.code === 401 || noAuthAcc.status === 401, 
    `code=${noAuthAcc.body.code}, status=${noAuthAcc.status}`);
  
  // 3. 已鉴权访问 get_pair_match_accumulate_info
  const accRes = await request('GET', '/api/blind_box/get_pair_match_accumulate_info?box_id=49', null, member.token);
  record('GET /api/blind_box/get_pair_match_accumulate_info', accRes.body.code === 200, 
    `code=${accRes.body.code}, msg=${accRes.body.msg}`);
  record('累积信息包含 win_rate', accRes.body.data?.win_rate !== undefined, 
    `win_rate=${accRes.body.data?.win_rate}`);
  record('累积信息包含 accumulate_count', accRes.body.data?.accumulate_count !== undefined, 
    `accumulate_count=${accRes.body.data?.accumulate_count}`);
  record('累积信息包含 guarantee_threshold', accRes.body.data?.guarantee_threshold !== undefined, 
    `guarantee_threshold=${accRes.body.data?.guarantee_threshold}`);
  
  // 4. 未鉴权访问 get_pair_match_box_goods → 401
  const noAuthGoods = await request('GET', '/api/blind_box/get_pair_match_box_goods?box_id=49');
  record('未鉴权访问碰撞商品被拒绝', noAuthGoods.body.code === 401 || noAuthGoods.status === 401, 
    `code=${noAuthGoods.body.code}, status=${noAuthGoods.status}`);
  
  // 5. 已鉴权访问 get_pair_match_box_goods
  const goodsRes = await request('GET', '/api/blind_box/get_pair_match_box_goods?box_id=49', null, member.token);
  record('GET /api/blind_box/get_pair_match_box_goods', goodsRes.body.code === 200, 
    `code=${goodsRes.body.code}, msg=${goodsRes.body.msg}`);
  record('碰撞商品返回数组', Array.isArray(goodsRes.body.data), 
    `type=${typeof goodsRes.body.data}`);
  
  // 6. 访问 box_match_guarantee_goods（公开）
  const guaranteeRes = await request('GET', '/api/blind_box/box_match_guarantee_goods?blind_box_id=49');
  record('GET /api/blind_box/box_match_guarantee_goods', guaranteeRes.body.code === 200, 
    `code=${guaranteeRes.body.code}, msg=${guaranteeRes.body.msg}`);
  
  // 7. GET choose_wish_goods（原站契约为 GET）
  // 先获取一个有效的 goods_id
  const boxGoods = await request('GET', '/api/blind_box/get_pair_match_box_goods?box_id=49', null, member.token);
  const goodsList = boxGoods.body.data || [];
  if (goodsList.length > 0) {
    const goodsId = goodsList[0].id;
    const chooseRes = await request('GET', `/api/blind_box/choose_wish_goods?box_id=49&goods_id=${goodsId}`, null, member.token);
    record('GET /api/blind_box/choose_wish_goods', chooseRes.body.code === 200, 
      `code=${chooseRes.body.code}, msg=${chooseRes.body.msg}`);
    record('愿望商品已选择', Number(chooseRes.body.data?.wish_goods_id) === Number(goodsId), 
      `wish_goods_id=${chooseRes.body.data?.wish_goods_id}, goodsId=${goodsId}`);
    
    // 8. GET pair_box_collision（原站契约为 GET）
    const collisionRes = await request('GET', `/api/blind_box/pair_box_collision?box_id=49&goods_id=${goodsId}&start_idx=1&end_idx=10`, null, member.token);
    record('GET /api/blind_box/pair_box_collision', collisionRes.body.code === 200, 
      `code=${collisionRes.body.code}, msg=${collisionRes.body.msg}`);
    record('碰撞结果包含 is_win', collisionRes.body.data?.is_win !== undefined, 
      `is_win=${collisionRes.body.data?.is_win}`);
    
    // 9. GET open_wish_card（需要累积保底）
    const openRes = await request('GET', `/api/blind_box/open_wish_card?box_id=49`, null, member.token);
    record('GET /api/blind_box/open_wish_card', openRes.body.code === 200 || openRes.body.code === 400, 
      `code=${openRes.body.code}, msg=${openRes.body.msg}`);
  } else {
    console.log('INFO box 49 没有 goods，跳过愿望/碰撞测试');
  }
  
  // 10. GET get_challengers_count（原路径 /api/blind_box/）
  const challengersRes = await request('GET', '/api/blind_box/get_challengers_count?blind_box_id=66');
  record('GET /api/blind_box/get_challengers_count', challengersRes.body.code === 200, 
    `code=${challengersRes.body.code}, msg=${challengersRes.body.msg}`);
  
  // 11. GET /api/lord_record/list
  const lordRes = await request('GET', '/api/lord_record/list?page=1&limit=10&blind_box_id=66');
  record('GET /api/lord_record/list', lordRes.body.code === 200, 
    `code=${lordRes.body.code}, msg=${lordRes.body.msg}`);
  
  // 12. GET /api/Rank/get_rank_info
  const rankRes = await request('GET', '/api/Rank/get_rank_info?interval=daily');
  record('GET /api/Rank/get_rank_info', rankRes.body.code === 200, 
    `code=${rankRes.body.code}, msg=${rankRes.body.msg}`);
  
  // 13. GET /api/member/get_my_card（需鉴权）
  const cardRes = await request('GET', '/api/member/get_my_card', null, member.token);
  record('GET /api/member/get_my_card', cardRes.body.code === 200, 
    `code=${cardRes.body.code}, msg=${cardRes.body.msg}`);
  
  // 14. 验证 POST 方法不再可用（原站契约是 GET）
  const postChoose = await request('POST', '/api/blind_box/choose_wish_goods', { box_id: 49, goods_id: 1 }, member.token);
  record('POST choose_wish_goods 不再可用（契约匹配）', postChoose.body.code === 404 || postChoose.status === 404, 
    `code=${postChoose.body.code}, status=${postChoose.status}`);
  
  console.log(`\n总计: ${passed.length} PASS, ${failed.length} FAIL`);
  
  // 保存证据
  const evidenceDir = path.join(__dirname, '../../../docs/evidence/' + RUN_ID + '');
  const evidencePath = path.join(evidenceDir, 'r15-p1-01-contract-match.json');
  fs.writeFileSync(evidencePath, JSON.stringify({
    passed: passed.length,
    failed: failed.length,
    passed_items: passed,
    failed_items: failed,
    member_id: member.memberId,
    contracts_checked: [
      'GET /api/blind_box/get_pair_match_accumulate_info',
      'GET /api/blind_box/get_pair_match_box_goods',
      'GET /api/blind_box/box_match_guarantee_goods',
      'GET /api/blind_box/choose_wish_goods',
      'GET /api/blind_box/pair_box_collision',
      'GET /api/blind_box/open_wish_card',
      'GET /api/blind_box/get_challengers_count',
      'GET /api/lord_record/list',
      'GET /api/Rank/get_rank_info',
      'GET /api/member/get_my_card',
    ]
  }, null, 2));
  console.log(`证据保存: ${evidencePath}`);
  
  process.exit(failed.length > 0 ? 1 : 0);
}

main().catch(e => {
  console.error('测试执行失败:', e.message);
  process.exit(1);
});
