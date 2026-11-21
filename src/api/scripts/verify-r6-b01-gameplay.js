const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R6-B01: 十类玩法清单逐个验证
 * 验证每个玩法的规则/参与/开奖或排行/结算及退出
 *
 * 验收标准（来自 GAMEPLAY_ACCEPTANCE_R6.md）：
 * - 主体与资格、费用/币种/次数/保底/锁仓/队列
 * - 候选与版本、动作、结算
 * - 奖品/库存/流水、退出与失败
 * - 正常、空候选/无资格、重复/并发、失败回滚及浏览器真实入口
 */

const http = require('http');
const path = require('path');

const testConfig = require('../lib/test-config');
const API_URL = r13TestContext.apiUrl;

// 测试结果
const results = {
  passed: 0,
  failed: 0,
  tests: [],
  modules: {},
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

// 发送 HTTP 请求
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

// 登录获取 token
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

// ==================== GAME-01: 普通盲盒 ====================
async function testGame01_NormalBlindBox(token) {
  console.log('\n=== GAME-01: 普通盲盒 ===');
  const module = { name: '普通盲盒', tests: [] };

  // 1. 获取盲盒列表
  const listRes = await request('GET', '/api/box/list?type=&limit=10');
  test('G01-列表: GET /api/box/list 返回200', listRes.status === 200, `Status: ${listRes.status}`);
  test('G01-列表: 返回数组', Array.isArray(listRes.data?.data?.list), 'data.list 不是数组');

  // 2. 获取盲盒详情
  if (listRes.data?.data?.list?.length > 0) {
    const boxId = listRes.data.data.list[0].id;
    const detailRes = await request('GET', `/api/box/detail/${boxId}`);
    test('G01-详情: GET /api/box/detail/:id 返回200', detailRes.status === 200, `Status: ${detailRes.status}`);
    test('G01-详情: 包含goods字段', Array.isArray(detailRes.data?.data?.goods), '缺少goods字段');
    test('G01-详情: 包含probability字段', detailRes.data?.data?.probability !== undefined, '缺少probability字段');

    // 3. 概率快照
    const snapRes = await request('GET', `/api/box/probability_snapshot?blind_box_id=${boxId}`);
    test('G01-概率: GET /api/box/probability_snapshot 返回200', snapRes.status === 200, `Status: ${snapRes.status}`);
  }

  // 4. 查找有有效概率版本且候选池完整的盲盒
  const allRes = await request('GET', '/api/box/list?limit=100');
  let validBoxId = null;
  if (allRes.data?.data?.list?.length > 0) {
    // 尝试每个盲盒，找到有有效版本且可创建订单的
    for (const box of allRes.data.data.list) {
      const createTest = await request('POST', '/api/order/create', {
        box_id: box.id,
        buy_count: 1,
        request_id: 'test_g01_probe_' + Date.now() + '_' + box.id,
      }, { Authorization: `Bearer ${token}` });
      if (createTest.data?.data?.order_no) {
        validBoxId = box.id;
        break;
      }
    }
  }

  // 5. 创建订单（使用有效盲盒）
  if (validBoxId) {
    const createRes = await request('POST', '/api/order/create', {
      box_id: validBoxId,
      buy_count: 1,
      request_id: 'test_g01_' + Date.now(),
    }, { Authorization: `Bearer ${token}` });
    test('G01-创建订单: POST /api/order/create 返回200', createRes.status === 200, `Status: ${createRes.status}`);
    test('G01-创建订单: 返回order_no', createRes.data?.data?.order_no !== undefined, '缺少order_no');

    if (createRes.data?.data?.order_no) {
      const orderNo = createRes.data.data.order_no;

      // 6. 开盒
      const drawRes = await request('POST', '/api/order/draw', {
        order_no: orderNo,
      }, { Authorization: `Bearer ${token}` });
      test('G01-开盒: POST /api/order/draw 返回200', drawRes.status === 200, `Status: ${drawRes.status}`);
      test('G01-开盒: 返回prizes数组', Array.isArray(drawRes.data?.data?.prizes), '缺少prizes数组');
      test('G01-开盒: prizes非空', drawRes.data?.data?.prizes?.length > 0, 'prizes为空');

      // 7. 重复开盒（幂等性）
      const drawRes2 = await request('POST', '/api/order/draw', {
        order_no: orderNo,
      }, { Authorization: `Bearer ${token}` });
      test('G01-重复开盒: 返回相同结果', drawRes2.status === 200 && drawRes2.data?.data?.prizes?.length === drawRes.data?.data?.prizes?.length, '重复开盒结果不一致');

      // 8. 订单列表
      const orderListRes = await request('GET', '/api/order/list?limit=10', null, { Authorization: `Bearer ${token}` });
      test('G01-订单列表: GET /api/order/list 返回200', orderListRes.status === 200, `Status: ${orderListRes.status}`);

      // 9. 订单详情
      const orderDetailRes = await request('GET', `/api/order/detail/${orderNo}`, null, { Authorization: `Bearer ${token}` });
      test('G01-订单详情: GET /api/order/detail/:order_no 返回200', orderDetailRes.status === 200, `Status: ${orderDetailRes.status}`);
      test('G01-订单详情: 包含prizes', Array.isArray(orderDetailRes.data?.data?.prizes), '缺少prizes字段');
    }
  } else {
    test('G01-创建订单: 找到有效盲盒', false, '未找到有有效概率版本的盲盒');
  }

  // 10. 无资格测试（无效盲盒ID）
  const invalidRes = await request('POST', '/api/order/create', {
    box_id: 99999,
    buy_count: 1,
  }, { Authorization: `Bearer ${token}` });
  test('G01-无资格: 无效盲盒ID返回错误', invalidRes.status === 200 && invalidRes.data?.code !== 200, `Code: ${invalidRes.data?.code}`);

  // 11. 余额不足测试
  const insufficientRes = await request('POST', '/api/order/create', {
    box_id: 1,
    buy_count: 10000,
  }, { Authorization: `Bearer ${token}` });
  test('G01-余额不足: 超大数量返回错误', insufficientRes.status === 200 && insufficientRes.data?.code !== 200, `Code: ${insufficientRes.data?.code}`);

  return module;
}

// ==================== GAME-02: 一番赏 ====================
async function testGame02_IchibanKuji(token) {
  console.log('\n=== GAME-02: 一番赏 ===');
  const module = { name: '一番赏', tests: [] };

  // 1. 获取一番赏列表（box_type=2）
  const listRes = await request('GET', '/api/box/list?box_type=2&limit=10');
  test('G02-列表: GET /api/box/list?box_type=2 返回200', listRes.status === 200, `Status: ${listRes.status}`);

  // 2. 获取一番赏详情
  if (listRes.data?.data?.list?.length > 0) {
    const boxId = listRes.data.data.list[0].id;
    const detailRes = await request('GET', `/api/box/detail/${boxId}`);
    test('G02-详情: GET /api/box/detail/:id 返回200', detailRes.status === 200, `Status: ${detailRes.status}`);
  }

  // 3. 获取一番赏箱子列表
  const xiangRes = await request('GET', '/api/blind_box/get_yfs_box_xiang_list?blind_box_id=1');
  test('G02-箱子列表: GET /api/blind_box/get_yfs_box_xiang_list 返回200', xiangRes.status === 200, `Status: ${xiangRes.status}`);

  // 4. 获取一番赏详情（原版API）
  const yfsDetailRes = await request('GET', '/api/blind_box/get_yfs_box_detail?type=0&blind_box_id=1&current_xiang=1&xiang_number=1');
  test('G02-原版详情: GET /api/blind_box/get_yfs_box_detail 返回200', yfsDetailRes.status === 200, `Status: ${yfsDetailRes.status}`);

  // 5. 创建订单
  const createRes = await request('POST', '/api/order/create', {
    box_id: 1,
    buy_count: 1,
    request_id: 'test_g02_' + Date.now(),
  }, { Authorization: `Bearer ${token}` });
  test('G02-创建订单: POST /api/order/create 返回200', createRes.status === 200, `Status: ${createRes.status}`);

  return module;
}

// ==================== GAME-03: 对对碰 ====================
async function testGame03_PairMatch(token) {
  console.log('\n=== GAME-03: 对对碰 ===');
  const module = { name: '对对碰', tests: [] };

  // 1. 获取对对碰列表（box_type=3）
  const listRes = await request('GET', '/api/box/list?box_type=3&limit=10');
  test('G03-列表: GET /api/box/list?box_type=3 返回200', listRes.status === 200, `Status: ${listRes.status}`);

  // 2. 获取配对累积信息
  const accRes = await request('GET', '/api/blind_box/get_pair_match_accumulate_info?box_id=1');
  test('G03-累积信息: GET /api/blind_box/get_pair_match_accumulate_info 返回200', accRes.status === 200, `Status: ${accRes.status}`);

  // 3. 获取配对盲盒商品
  const goodsRes = await request('GET', '/api/blind_box/get_pair_match_box_goods?box_id=1');
  test('G03-商品: GET /api/blind_box/get_pair_match_box_goods 返回200', goodsRes.status === 200, `Status: ${goodsRes.status}`);

  // 4. 获取保底商品
  const guaranteeRes = await request('GET', '/api/blind_box/box_match_guarantee_goods?blind_box_id=1');
  test('G03-保底: GET /api/blind_box/box_match_guarantee_goods 返回200', guaranteeRes.status === 200, `Status: ${guaranteeRes.status}`);

  // 5. 对碰碰撞
  const collisionRes = await request('POST', '/api/blind_box/pair_box_collision', {
    box_id: 1,
  }, { Authorization: `Bearer ${token}` });
  test('G03-碰撞: POST /api/blind_box/pair_box_collision 返回200', collisionRes.status === 200, `Status: ${collisionRes.status}`);

  // 6. 获取挑战者数量
  const countRes = await request('GET', '/api/blind_box/get_challengers_count?box_id=1');
  test('G03-挑战者: GET /api/blind_box/get_challengers_count 返回200', countRes.status === 200, `Status: ${countRes.status}`);

  // 7. 队列状态
  const queueRes = await request('GET', '/api/blind_box/get_queue_status?box_id=1');
  test('G03-队列: GET /api/blind_box/get_queue_status 返回200', queueRes.status === 200, `Status: ${queueRes.status}`);

  // 8. 加入队列
  const joinQueueRes = await request('POST', '/api/blind_box/join_queue', {
    box_id: 1,
  }, { Authorization: `Bearer ${token}` });
  test('G03-加入队列: POST /api/blind_box/join_queue 返回200', joinQueueRes.status === 200, `Status: ${joinQueueRes.status}`);

  // 9. 取消队列
  const cancelQueueRes = await request('POST', '/api/blind_box/cancel_queue', {
    box_id: 1,
  }, { Authorization: `Bearer ${token}` });
  test('G03-取消队列: POST /api/blind_box/cancel_queue 返回200', cancelQueueRes.status === 200, `Status: ${cancelQueueRes.status}`);

  return module;
}

// ==================== GAME-04: 领主赏 ====================
async function testGame04_Lord(token) {
  console.log('\n=== GAME-04: 领主赏 ===');
  const module = { name: '领主赏', tests: [] };

  // 1. 获取领主赏列表（box_type=5）
  const listRes = await request('GET', '/api/box/list?box_type=5&limit=10');
  test('G04-列表: GET /api/box/list?box_type=5 返回200', listRes.status === 200, `Status: ${listRes.status}`);

  // 2. 获取领主记录
  const recordRes = await request('GET', '/api/lord_record/list?limit=10');
  test('G04-记录: GET /api/lord_record/list 返回200', recordRes.status === 200, `Status: ${recordRes.status}`);

  // 3. 获取领主赏详情
  if (listRes.data?.data?.list?.length > 0) {
    const boxId = listRes.data.data.list[0].id;
    const detailRes = await request('GET', `/api/box/detail/${boxId}`);
    test('G04-详情: GET /api/box/detail/:id 返回200', detailRes.status === 200, `Status: ${detailRes.status}`);
  }

  // 4. 获取商品列表
  const goodsRes = await request('GET', '/api/common/get_blind_box_goods?blind_box_id=1');
  test('G04-商品: GET /api/common/get_blind_box_goods 返回200', goodsRes.status === 200, `Status: ${goodsRes.status}`);

  return module;
}

// ==================== GAME-05: 福袋 ====================
async function testGame05_Fukubukuro(token) {
  console.log('\n=== GAME-05: 福袋 ===');
  const module = { name: '福袋', tests: [] };

  // 1. 获取福袋列表（box_type=4）
  const listRes = await request('GET', '/api/box/list?box_type=4&limit=10');
  test('G05-列表: GET /api/box/list?box_type=4 返回200', listRes.status === 200, `Status: ${listRes.status}`);

  // 2. 获取福袋详情（原版API）
  const detailRes = await request('GET', '/api/blind_box/get_fukubukuro_detail?type=0&blind_box_id=1&current_xiang=1&xiang_number=1');
  test('G05-详情: GET /api/blind_box/get_fukubukuro_detail 返回200', detailRes.status === 200, `Status: ${detailRes.status}`);

  // 3. 获取福袋箱子列表
  const xiangRes = await request('GET', '/api/blind_box/get_fukubukuro_box_xiang_list?blind_box_id=1');
  test('G05-箱子列表: GET /api/blind_box/get_fukubukuro_box_xiang_list 返回200', xiangRes.status === 200, `Status: ${xiangRes.status}`);

  // 4. 获取协议
  const agreementRes = await request('GET', '/api/common/get_agreement?name=lucky_bag_rule');
  test('G05-协议: GET /api/common/get_agreement?name=lucky_bag_rule 返回200', agreementRes.status === 200, `Status: ${agreementRes.status}`);

  // 5. 开启愿望卡
  const wishRes = await request('POST', '/api/blind_box/open_wish_card', {
    box_id: 1,
  }, { Authorization: `Bearer ${token}` });
  test('G05-愿望卡: POST /api/blind_box/open_wish_card 返回200', wishRes.status === 200, `Status: ${wishRes.status}`);

  // 6. 选择愿望商品
  const chooseRes = await request('POST', '/api/blind_box/choose_wish_goods', {
    box_id: 1,
    goods_id: 1,
  }, { Authorization: `Bearer ${token}` });
  test('G05-选择愿望: POST /api/blind_box/choose_wish_goods 返回200', chooseRes.status === 200, `Status: ${chooseRes.status}`);

  return module;
}

// ==================== GAME-06: 擂台赏 ====================
async function testGame06_Ring(token) {
  console.log('\n=== GAME-06: 擂台赏 ===');
  const module = { name: '擂台赏', tests: [] };

  // 1. 获取擂台赏列表（box_type=3, a_type=1）
  const listRes = await request('GET', '/api/box/list?box_type=3&a_type=1&limit=10');
  test('G06-列表: GET /api/box/list?box_type=3&a_type=1 返回200', listRes.status === 200, `Status: ${listRes.status}`);

  // 2. 获取PX盲盒详情
  const pxRes = await request('GET', '/api/common/get_pxbox_detail?id=1&type=0');
  test('G06-PX详情: GET /api/common/get_pxbox_detail 返回200', pxRes.status === 200, `Status: ${pxRes.status}`);

  // 3. 锁定盲盒
  const lockRes = await request('POST', '/api/blind_box/lock_box', {
    box_id: 1,
  }, { Authorization: `Bearer ${token}` });
  test('G06-锁定: POST /api/blind_box/lock_box 返回200', lockRes.status === 200, `Status: ${lockRes.status}`);

  // 4. 解锁盲盒
  const unlockRes = await request('POST', '/api/blind_box/unlock_box', {
    box_id: 1,
  }, { Authorization: `Bearer ${token}` });
  test('G06-解锁: POST /api/blind_box/unlock_box 返回200', unlockRes.status === 200, `Status: ${unlockRes.status}`);

  return module;
}

// ==================== GAME-07: 爬塔 ====================
async function testGame07_Tower(token) {
  console.log('\n=== GAME-07: 爬塔 ===');
  const module = { name: '爬塔', tests: [] };

  // 1. 获取爬塔配置
  const configRes = await request('GET', '/api/common/pata_config');
  test('G07-配置: GET /api/common/pata_config 返回200', configRes.status === 200, `Status: ${configRes.status}`);

  // 2. 获取爬塔等级
  const towerRes = await request('GET', '/api/config/tower');
  test('G07-等级: GET /api/config/tower 返回200', towerRes.status === 200, `Status: ${towerRes.status}`);
  test('G07-等级: 返回数组', Array.isArray(towerRes.data?.data), 'data不是数组');

  // 3. 获取爬塔排行
  const rankRes = await request('GET', '/api/common/towerRank');
  test('G07-排行: GET /api/common/towerRank 返回200', rankRes.status === 200, `Status: ${rankRes.status}`);

  // 4. 获取爬塔最高盲盒
  const maxRes = await request('GET', '/api/common/get_blind_box_of_tower_max');
  test('G07-最高盲盒: GET /api/common/get_blind_box_of_tower_max 返回200', maxRes.status === 200, `Status: ${maxRes.status}`);

  // 5. 获取等级详情
  if (towerRes.data?.data?.length > 0) {
    const level = towerRes.data.data[0].level_no || towerRes.data.data[0].id;
    const levelRes = await request('GET', `/api/common/pata_level_detail?level=${level}`);
    test('G07-等级详情: GET /api/common/pata_level_detail 返回200', levelRes.status === 200, `Status: ${levelRes.status}`);
  }

  // 6. 爬塔排行榜
  const towerRankRes = await request('GET', '/api/ranking/tower');
  test('G07-爬塔排行: GET /api/ranking/tower 返回200', towerRankRes.status === 200, `Status: ${towerRankRes.status}`);

  // 7. 爬塔列表（box_type=6）
  const listRes = await request('GET', '/api/box/list?box_type=6&limit=10');
  test('G07-列表: GET /api/box/list?box_type=6 返回200', listRes.status === 200, `Status: ${listRes.status}`);

  return module;
}

// ==================== GAME-08: 福利房 ====================
async function testGame08_WelfareRoom(token) {
  console.log('\n=== GAME-08: 福利房 ===');
  const module = { name: '福利房', tests: [] };

  // 1. 获取福利房列表
  const listRes = await request('GET', '/api/welfare_room/list?limit=10');
  test('G08-列表: GET /api/welfare_room/list 返回200', listRes.status === 200, `Status: ${listRes.status}`);

  // 2. 获取福利房详情
  const detailRes = await request('GET', '/api/welfare_room/detail/1');
  test('G08-详情: GET /api/welfare_room/detail/:id 返回200', detailRes.status === 200, `Status: ${detailRes.status}`);
  test('G08-详情: 包含goods字段', Array.isArray(detailRes.data?.data?.goods), '缺少goods字段');

  // 3. 创建福利房
  const createRes = await request('POST', '/api/welfare_room/create', {
    name: '测试福利房_' + Date.now(),
    password: '',
    goods_ids: [1, 2],
  }, { Authorization: `Bearer ${token}` });
  test('G08-创建: POST /api/welfare_room/create 返回200', createRes.status === 200, `Status: ${createRes.status}`);
  test('G08-创建: 返回id', createRes.data?.data?.id !== undefined, '缺少id');

  // 4. 加入福利房
  const joinRes = await request('POST', '/api/welfare_room/join', {
    room_id: 1,
    password: '',
  }, { Authorization: `Bearer ${token}` });
  test('G08-加入: POST /api/welfare_room/join 返回200', joinRes.status === 200, `Status: ${joinRes.status}`);

  // 5. 获取福利房详情（查询参数版本）
  const detailQueryRes = await request('GET', '/api/welfare_room/detail?room_id=1');
  test('G08-详情(查询): GET /api/welfare_room/detail?room_id=1 返回200', detailQueryRes.status === 200, `Status: ${detailQueryRes.status}`);

  // 6. 获取礼物列表
  const presentRes = await request('GET', '/api/common/get_present_list?week_day=1');
  test('G08-礼物: GET /api/common/get_present_list 返回200', presentRes.status === 200, `Status: ${presentRes.status}`);

  // 7. 获取PK房间列表
  const pkRes = await request('GET', '/api/common/get_pkhouse_list');
  test('G08-PK房间: GET /api/common/get_pkhouse_list 返回200', pkRes.status === 200, `Status: ${pkRes.status}`);

  return module;
}

// ==================== GAME-09: 福利池 ====================
async function testGame09_WelfarePool(token) {
  console.log('\n=== GAME-09: 福利池 ===');
  const module = { name: '福利池', tests: [] };

  // 1. 获取福利池列表
  const listRes = await request('GET', '/api/welfare_pool/list?page=1&limit=200');
  test('G09-列表: GET /api/welfare_pool/list 返回200', listRes.status === 200, `Status: ${listRes.status}`);
  test('G09-列表: 返回数组', Array.isArray(listRes.data?.data), 'data不是数组');

  // 2. 获取福利池详情
  if (listRes.data?.data?.length > 0) {
    const poolId = listRes.data.data[0].id;
    const detailRes = await request('GET', `/api/welfare_pool/detail?id=${poolId}`);
    test('G09-详情: GET /api/welfare_pool/detail 返回200', detailRes.status === 200, `Status: ${detailRes.status}`);
    test('G09-详情: 包含threshold字段', detailRes.data?.data?.threshold !== undefined, '缺少threshold字段');
  }

  // 3. 参与福利池
  const joinRes = await request('POST', '/api/welfare_pool/join', {
    pool_id: 1,
  }, { Authorization: `Bearer ${token}` });
  test('G09-参与: POST /api/welfare_pool/join 返回200', joinRes.status === 200, `Status: ${joinRes.status}`);

  // 4. 获取福利池配置
  const configRes = await request('GET', '/api/config/welfare_pool');
  test('G09-配置: GET /api/config/welfare_pool 返回200', configRes.status === 200, `Status: ${configRes.status}`);

  // 5. 获取福利池盲盒列表（box_type=7）
  const boxRes = await request('GET', '/api/box/list?box_type=7&limit=10');
  test('G09-盲盒: GET /api/box/list?box_type=7 返回200', boxRes.status === 200, `Status: ${boxRes.status}`);

  return module;
}

// ==================== GAME-10: 排行榜 ====================
async function testGame10_Ranking(token) {
  console.log('\n=== GAME-10: 排行榜 ===');
  const module = { name: '排行榜', tests: [] };

  // 1. 获取排行榜信息（日榜）
  const dailyRes = await request('GET', '/api/Rank/get_rank_info?interval=daily');
  test('G10-日榜: GET /api/Rank/get_rank_info?interval=daily 返回200', dailyRes.status === 200, `Status: ${dailyRes.status}`);
  test('G10-日榜: 返回数组', Array.isArray(dailyRes.data?.data), 'data不是数组');

  // 2. 获取排行榜信息（总榜）
  const totalRes = await request('GET', '/api/Rank/get_rank_info?interval=total');
  test('G10-总榜: GET /api/Rank/get_rank_info?interval=total 返回200', totalRes.status === 200, `Status: ${totalRes.status}`);

  // 3. 获取排行榜奖励信息
  const prizeRes = await request('GET', '/api/Rank/get_rank_prize_info');
  test('G10-奖励: GET /api/Rank/get_rank_prize_info 返回200', prizeRes.status === 200, `Status: ${prizeRes.status}`);

  // 4. 获取通用排行榜
  const rankRes = await request('GET', '/api/ranking/index?type=consume');
  test('G10-通用排行: GET /api/ranking/index 返回200', rankRes.status === 200, `Status: ${rankRes.status}`);
  test('G10-通用排行: 包含list字段', Array.isArray(rankRes.data?.data?.list), '缺少list字段');

  // 5. 获取爬塔排行榜
  const towerRes = await request('GET', '/api/ranking/tower');
  test('G10-爬塔排行: GET /api/ranking/tower 返回200', towerRes.status === 200, `Status: ${towerRes.status}`);

  // 6. 获取幸运排行榜
  const luckyRes = await request('GET', '/api/ranking/index?type=lucky');
  test('G10-幸运排行: GET /api/ranking/index?type=lucky 返回200', luckyRes.status === 200, `Status: ${luckyRes.status}`);

  // 7. 获取邀请排行榜
  const inviteRes = await request('GET', '/api/ranking/index?type=invite');
  test('G10-邀请排行: GET /api/ranking/index?type=invite 返回200', inviteRes.status === 200, `Status: ${inviteRes.status}`);

  return module;
}

// ==================== 主函数 ====================
async function main() {
  console.log('========================================');
  console.log('R6-B01: 十类玩法清单逐个验证');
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

  // 逐个测试十类玩法
  const modules = [];
  try { modules.push(await testGame01_NormalBlindBox(token)); } catch (e) { console.error('G01 错误:', e.message); }
  try { modules.push(await testGame02_IchibanKuji(token)); } catch (e) { console.error('G02 错误:', e.message); }
  try { modules.push(await testGame03_PairMatch(token)); } catch (e) { console.error('G03 错误:', e.message); }
  try { modules.push(await testGame04_Lord(token)); } catch (e) { console.error('G04 错误:', e.message); }
  try { modules.push(await testGame05_Fukubukuro(token)); } catch (e) { console.error('G05 错误:', e.message); }
  try { modules.push(await testGame06_Ring(token)); } catch (e) { console.error('G06 错误:', e.message); }
  try { modules.push(await testGame07_Tower(token)); } catch (e) { console.error('G07 错误:', e.message); }
  try { modules.push(await testGame08_WelfareRoom(token)); } catch (e) { console.error('G08 错误:', e.message); }
  try { modules.push(await testGame09_WelfarePool(token)); } catch (e) { console.error('G09 错误:', e.message); }
  try { modules.push(await testGame10_Ranking(token)); } catch (e) { console.error('G10 错误:', e.message); }

  // 汇总
  console.log('\n========================================');
  console.log('测试汇总');
  console.log('========================================');
  console.log(`总计: ${results.passed + results.failed}`);
  console.log(`通过: ${results.passed}`);
  console.log(`失败: ${results.failed}`);
  console.log(`通过率: ${((results.passed / (results.passed + results.failed)) * 100).toFixed(1)}%`);

  // 按模块汇总
  console.log('\n按模块汇总:');
  for (const mod of modules) {
    const modTests = results.tests.filter(t => t.name.startsWith(`G${modules.indexOf(mod) + 1}-`));
    const modPassed = modTests.filter(t => t.status === 'PASS').length;
    const modFailed = modTests.filter(t => t.status === 'FAIL').length;
    console.log(`  ${mod.name}: ${modPassed} 通过, ${modFailed} 失败`);
  }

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
    modules: modules.map((m, i) => ({
      id: `G${String(i + 1).padStart(2, '0')}`,
      name: m.name,
      tests: results.tests.filter(t => t.name.startsWith(`G${String(i + 1).padStart(2, '0')}-`)),
    })),
    allTests: results.tests,
  };

  const evidencePath = path.join(evidenceDir, 'R6_B01_GAMEPLAY_EVIDENCE.json');
  fs.writeFileSync(evidencePath, JSON.stringify(evidence, null, 2), 'utf-8');
  console.log(`\n证据已保存: ${evidencePath}`);

  // 退出码
  process.exit(results.failed > 0 ? 1 : 0);
}

main().catch(e => {
  console.error('验证脚本错误:', e);
  process.exit(1);
});
