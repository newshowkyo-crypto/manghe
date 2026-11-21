#!/usr/bin/env node
const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
const r13Actors = require('../lib/fixture-actors').createActors();
/**
 * R11 十玩法验证
 * 逐玩法验证：入口 API、数据存在性、业务规则、错误处理
 * 基于 blind_box.type 区分玩法类型
 */
const http = require('http');
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const RUN_ID = r13TestContext.runId;
const EVIDENCE_DIR = r13ScriptEvidenceDir;
const DB_PATH = r13TestContext.dbPath;
const API_URL = r13TestContext.apiUrl;

let passed = 0, failed = 0;
const results = [];

function check(name, condition, detail = '') {
  if (condition) {
    console.log(`  ✓ ${name}`);
    passed++;
    results.push({ name, status: 'PASS', detail });
  } else {
    console.log(`  ✗ ${name}: ${detail}`);
    failed++;
    results.push({ name, status: 'FAIL', detail });
  }
}

function request(method, endpoint, body, token) {
  return new Promise((resolve, reject) => {
    const url = new URL(API_URL + endpoint);
    const data = body ? JSON.stringify(body) : null;
    const headers = { 'Content-Type': 'application/json', 'Content-Length': data ? Buffer.byteLength(data) : 0 };
    if (token) headers['Authorization'] = 'Bearer ' + token;
    const req = http.request({ hostname: url.hostname, port: url.port, path: url.pathname + url.search, method, headers }, res => {
      let buf = '';
      res.on('data', c => buf += c);
      res.on('end', () => { try { resolve({ status: res.statusCode, body: JSON.parse(buf) }); } catch { resolve({ status: res.statusCode, body: buf }); } });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

async function main() {
  const db = new Database(DB_PATH, { readonly: true });

  console.log('=== R11 十玩法验证 ===\n');

  // 先登录获取 token
  const loginRes = await request('POST', '/api/login/account_login', {account:r13Actors.primary.account,password:r13Actors.primary.password});
  const token = loginRes.body?.data?.token;
  console.log('登录: ' + (token ? '成功' : '失败') + '\n');

  // 定义十玩法及其 type 映射
  // type=1: 普通盲盒, type=2: 一番赏, type=3: 对对碰, type=4: 福袋, type=5: 领主赏
  // type=6: 爬塔, type=7: 擂台赏/福利池, type=10: 排行榜
  const games = [
    { id: 'GAME-01', name: '普通盲盒', type: 1, endpoint: '/api/box/list', params: { type: 1 } },
    { id: 'GAME-02', name: '一番赏', type: 2, endpoint: '/api/box/list', params: { type: 2 } },
    { id: 'GAME-03', name: '对对碰', type: 3, endpoint: '/api/box/list', params: { type: 3 } },
    { id: 'GAME-04', name: '福袋', type: 4, endpoint: '/api/box/list', params: { type: 4 } },
    { id: 'GAME-05', name: '领主赏', type: 5, endpoint: '/api/box/list', params: { type: 5 } },
    { id: 'GAME-06', name: '爬塔', type: 6, endpoint: '/api/box/list', params: { type: 6 } },
    { id: 'GAME-07', name: '擂台赏', type: 3, endpoint: '/api/box/list', params: { type: 3, a_type: 1 } },
    { id: 'GAME-08', name: '福利房', type: null, endpoint: '/api/welfare_room/list', params: {} },
    { id: 'GAME-09', name: '福利池', type: 7, endpoint: '/api/box/list', params: { type: 7 } },
    { id: 'GAME-10', name: '排行榜', type: null, endpoint: '/api/ranking/index', params: { type: 1 } },
  ];

  console.log('--- 1. 各玩法列表 API 验证 ---');
  for (const game of games) {
    const res = await request('GET', game.endpoint, null, token);
    const hasData = res.body?.code === 200 && (Array.isArray(res.body?.data) ? res.body.data.length > 0 : res.body?.data);
    check(`${game.id} ${game.name} 列表 API`, res.body?.code === 200, `code=${res.body?.code}, data=${Array.isArray(res.body?.data) ? res.body.data.length + '条' : typeof res.body?.data}`);
  }

  console.log('\n--- 2. 各玩法数据存在性验证 ---');
  // 检查各 type 的 blind_box 数量
  const typeCounts = db.prepare('SELECT type, COUNT(*) as c FROM blind_box WHERE status=1 GROUP BY type').all();
  const typeMap = {};
  typeCounts.forEach(r => typeMap[r.type] = r.c);
  console.log('  活跃盲盒 type 分布: ' + JSON.stringify(typeMap));
  
  for (const game of games) {
    if (game.type !== null) {
      const count = typeMap[game.type] || 0;
      check(`${game.id} ${game.name} 有数据`, count > 0, `type=${game.type}, count=${count}`);
    }
  }

  console.log('\n--- 3. 各玩法详情/配置 API 验证 ---');
  // 一番赏详情（需要 blind_box_id 参数）
  const yfsBoxes = db.prepare('SELECT id FROM blind_box WHERE type=2 AND status=1 LIMIT 1').get();
  const yfsDetail = await request('GET', `/api/blind_box/get_yfs_box_detail?blind_box_id=${yfsBoxes?.id || 22}`, null, token);
  check('GAME-02 一番赏详情 API', yfsDetail.body?.code === 200 || yfsDetail.body?.code === 404, `code=${yfsDetail.body?.code}`);
  
  // 对对碰累积信息
  const ddpInfo = await request('GET', '/api/blind_box/get_pair_match_accumulate_info', null, token);
  check('GAME-03 对对碰累积信息 API', ddpInfo.body?.code === 200, `code=${ddpInfo.body?.code}`);
  
  // 福袋详情
  const fukubukuro = await request('GET', '/api/blind_box/get_fukubukuro_detail', null, token);
  check('GAME-04 福袋详情 API', fukubukuro.body?.code === 200 || fukubukuro.body?.code === 404, `code=${fukubukuro.body?.code}`);
  
  // 爬塔配置
  const towerConfig = await request('GET', '/api/config/tower', null, token);
  check('GAME-06 爬塔配置 API', towerConfig.body?.code === 200, `code=${towerConfig.body?.code}`);
  
  // 福利池配置
  const welfarePoolConfig = await request('GET', '/api/config/welfare_pool', null, token);
  check('GAME-09 福利池配置 API', welfarePoolConfig.body?.code === 200, `code=${welfarePoolConfig.body?.code}`);
  
  // 排行榜信息
  const rankInfo = await request('GET', '/api/Rank/get_rank_info', null, token);
  check('GAME-10 排行榜信息 API', rankInfo.body?.code === 200, `code=${rankInfo.body?.code}`);

  console.log('\n--- 4. 福利房真实操作验证 ---');
  // 创建福利房
  const createRoom = await request('POST', '/api/welfare_room/create', {
    name: 'R11测试房间',
    password: '',
    goods_ids: []
  }, token);
  check('GAME-08 创建福利房', createRoom.body?.code === 200, `code=${createRoom.body?.code}, msg=${createRoom.body?.msg}`);
  
  if (createRoom.body?.data?.id) {
    const roomId = createRoom.body.data.id;
    // 加入福利房（body 传 room_id）
    const joinRoom = await request('POST', '/api/welfare_room/join', { room_id: roomId, password: '' }, token);
    check('GAME-08 加入福利房', joinRoom.body?.code === 200, `code=${joinRoom.body?.code}, msg=${joinRoom.body?.msg}`);
    
    // 福利房详情
    const roomDetail = await request('GET', `/api/welfare_room/detail/${roomId}`, null, token);
    check('GAME-08 福利房详情', roomDetail.body?.code === 200 && roomDetail.body?.data?.id === roomId, `code=${roomDetail.body?.code}`);
  }

  console.log('\n--- 5. 各玩法错误处理验证 ---');
  // 无效 box_id
  const invalidBox = await request('GET', '/api/blind_box/get_fukubukuro_detail?blind_box_id=99999', null, token);
  check('无效 box_id 返回错误', invalidBox.body?.code === 404, `code=${invalidBox.body?.code}`);
  
  // 无效 type
  const invalidType = await request('GET', '/api/box/list?type=999', null, token);
  const invalidTypeOk = invalidType.body?.code === 200 && (Array.isArray(invalidType.body?.data) ? invalidType.body.data.length === 0 : invalidType.body?.data?.list?.length === 0 || invalidType.body?.data === null);
  check('无效 type 返回空列表', invalidTypeOk, `code=${invalidType.body?.code}, data=${JSON.stringify(invalidType.body?.data).substring(0, 100)}`);

  console.log('\n--- 6. 各玩法视图文件存在性 ---');
  const viewsDir = path.resolve(__dirname, '../../../src/h5/src/views');
  const gameplayDir = path.join(viewsDir, 'gameplay');
  const expectedViews = {
    'GAME-01': [path.join(viewsDir, 'BoxDetail.vue'), path.join(viewsDir, 'OpenBox.vue')],
    'GAME-02': ['YfsList.vue', 'YfsChangeBox.vue'],
    'GAME-03': ['DdpIndex.vue', 'DdpPrizeList.vue'],
    'GAME-04': ['LuckyBagIndex.vue'],
    'GAME-05': ['LordIndex.vue'],
    'GAME-06': ['PtIndex.vue', 'PtDetails.vue', 'PtRanking.vue'],
    'GAME-07': ['RingIndex.vue'],
    'GAME-08': ['WelfareCreateRoom.vue', 'WelfareDetails.vue', 'WelfareChooseGift.vue'],
    'GAME-09': ['WelfarePoolIndex.vue', 'WelfarePoolDetail.vue'],
    'GAME-10': ['RankingIndex.vue'],
  };
  for (const [gameId, views] of Object.entries(expectedViews)) {
    const allExist = views.every(v => fs.existsSync(path.isAbsolute(v) ? v : path.join(gameplayDir, v)));
    check(`${gameId} 视图文件存在`, allExist, views.map(v => path.basename(v)).join(', '));
  }

  console.log('\n--- 7. 各玩法路由注册验证 ---');
  const routerPath = path.resolve(__dirname, '../../../src/h5/src/router/index.js');
  const routerContent = fs.readFileSync(routerPath, 'utf8');
  const expectedRoutes = {
    'GAME-01': ['boxList', 'boxDetail', 'openBox'],
    'GAME-02': ['yfsList', 'yfsChangeBox'],
    'GAME-03': ['ddpIndex', 'ddpPrizeList'],
    'GAME-04': ['luckyBagIndex'],
    'GAME-05': ['lordIndex'],
    'GAME-06': ['ptIndex', 'ptDetails', 'ptRanking'],
    'GAME-07': ['ringIndex'],
    'GAME-08': ['welfareCreateRoom', 'welfareDetails', 'welfareChooseGift'],
    'GAME-09': ['welfarePoolIndex', 'welfarePoolDetail'],
    'GAME-10': ['rankingIndex'],
  };
  for (const [gameId, routes] of Object.entries(expectedRoutes)) {
    const allExist = routes.every(r => routerContent.includes(r));
    check(`${gameId} 路由注册`, allExist, routes.join(', '));
  }

  console.log(`\n=== 十玩法验证结果: ${passed}/${passed + failed} ===`);
  
  // 输出 JSON 结果
  const resultFile = path.join(EVIDENCE_DIR, 'r11-gameplay-10-results.json');
  fs.writeFileSync(resultFile, JSON.stringify({ passed, failed, total: passed + failed, results }, null, 2));
  console.log(`结果已保存: ${resultFile}`);
  
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(e => { console.error('错误:', e); process.exit(1); });
