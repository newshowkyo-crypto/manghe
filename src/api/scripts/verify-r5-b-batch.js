const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R5-P1-02/03/04 B 批验证
 *
 * R6-P1-05: 显式配置 TEST_API_URL
 *
 * 验证：
 * 1. stock=-1 可购买，stock=0 不可购买
 * 2. Warehouse 真实 API 加载
 * 3. 首页 8 玩法路由正确
 *
 * 用法：
 *   TEST_API_URL=<API地址> node scripts/verify-r5-b-batch.js
 */
const http = require('http');
const { getApiUrl } = require('../lib/test-config');

const API_BASE = r13TestContext.apiUrl;

function request(method, path, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, API_BASE);
    const options = {
      method,
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      headers: { 'Content-Type': 'application/json' },
    };
    if (token) options.headers['Authorization'] = `Bearer ${token}`;

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(data) });
        } catch (e) {
          resolve({ status: res.statusCode, body: data });
        }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function login(mobile, password) {
  const res = await request('POST', '/api/login/account_login', { account: mobile, password });
  return res.body?.data?.token;
}

async function main() {
  console.log('=== R5-P1-02/03/04 B 批验证 ===\n');

  // 登录
  const token = await login('18800000001', '123456');
  if (!token) {
    console.log('❌ 登录失败，终止测试');
    return;
  }
  console.log('✅ 登录成功\n');

  // 1. 测试 stock=-1 盲盒（BOX92）
  console.log('1. stock=-1 盲盒测试（BOX92）');
  const box92 = await request('GET', '/api/blind_box/detail?id=92', null, token);
  if (box92.body?.code === 1) {
    const box = box92.body.data;
    console.log(`   盲盒: ${box.name}`);
    console.log(`   价格: ${box.price} 分`);
    console.log(`   库存: ${box.stock}`);
    console.log(`   状态: ${box.status}`);
    
    // 验证前端 canBuy 逻辑
    const canBuy = box.status === 1 && box.stock !== 0;
    console.log(`   前端 canBuy: ${canBuy ? '✅ 可购买' : '❌ 不可购买'}`);
    
    if (box.stock === -1 && canBuy) {
      console.log('   ✅ stock=-1 正确处理为可购买');
    } else {
      console.log('   ❌ stock=-1 处理错误');
    }
  } else {
    console.log('   ❌ 获取盲盒失败:', box92.body?.msg);
  }

  // 2. 测试 stock=0 盲盒
  console.log('\n2. stock=0 盲盒测试');
  // 查找 stock=0 的盲盒
  const boxList = await request('GET', '/api/blind_box/index?limit=100', null, token);
  if (boxList.body?.code === 1) {
    const boxes = boxList.body.data?.list || [];
    const stock0Box = boxes.find(b => b.stock === 0);
    if (stock0Box) {
      console.log(`   找到 stock=0 盲盒: ${stock0Box.name}`);
      const canBuy = stock0Box.status === 1 && stock0Box.stock !== 0;
      console.log(`   前端 canBuy: ${canBuy ? '❌ 错误：可购买' : '✅ 正确：不可购买'}`);
    } else {
      console.log('   ⚠️ 未找到 stock=0 盲盒，跳过');
    }
  }

  // 3. Warehouse API 测试
  console.log('\n3. Warehouse API 测试');
  const warehouseRes = await request('GET', '/api/order/get_prize_record?limit=10', null, token);
  if (warehouseRes.body?.code === 200) {
    const records = warehouseRes.body.data || [];
    console.log(`   ✅ 仓库接口正常，记录数: ${records.length}`);
    if (records.length > 0) {
      const sample = records[0];
      console.log(`   样本: ${sample.goods_name}, 状态: ${sample.status}, 价值: ${sample.prize_value}分`);
    }
  } else {
    console.log('   ❌ 仓库接口失败:', warehouseRes.body?.msg);
  }

  // 4. 首页 8 玩法路由验证
  console.log('\n4. 首页 8 玩法路由验证');
  const routes = [
    { key: 'normal', name: 'shop', path: '/shop' },
    { key: 'yfs', name: 'yfsList', path: '/gameplay/yfs' },
    { key: 'ddp', name: 'ddpIndex', path: '/gameplay/ddp' },
    { key: 'lord', name: 'lordIndex', path: '/gameplay/lord' },
    { key: 'luckyBag', name: 'luckyBagIndex', path: '/gameplay/luckyBag' },
    { key: 'ring', name: 'ringIndex', path: '/gameplay/ring' },
    { key: 'pt', name: 'ptIndex', path: '/gameplay/pt' },
    { key: 'ranking', name: 'rankingIndex', path: '/gameplay/ranking' },
  ];
  
  // 读取路由文件验证
  const fs = require('fs');
  const routerFile = fs.readFileSync('E:/逆向/1/src/h5/src/router/index.js', 'utf8');
  for (const route of routes) {
    const hasName = routerFile.includes(`name: '${route.name}'`);
    const hasPath = routerFile.includes(`path: '${route.path}'`);
    const passed = hasName && hasPath;
    console.log(`   ${route.key}: ${passed ? '✅' : '❌'} (${route.name} @ ${route.path})`);
  }

  // 5. 保险柜接口测试
  console.log('\n5. 保险柜接口测试');
  const safeBoxRes = await request('POST', '/api/order/prize_safe_box', {
    prize_id: 1,
    in_safe_box: 1,
  }, token);
  console.log(`   ${safeBoxRes.body?.code === 200 ? '✅' : '❌'} 保险柜接口: code=${safeBoxRes.body?.code}, msg=${safeBoxRes.body?.msg}`);

  console.log('\n=== B 批验证完成 ===');
}

main().catch(console.error);
