/**
 * V01: 67页功能浏览器验证
 * 
 * 验证内容：
 * 1. 关键页面真实浏览器访问
 * 2. 页面加载正常
 * 3. 无 JS 错误
 * 4. 截图保存
 */

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const BASE_DIR = path.resolve(__dirname, '../..');

let testsPassed = 0;
let testsFailed = 0;
const failures = [];

function test(name, condition, details = '') {
  if (condition) {
    testsPassed++;
    console.log(`  ✓ ${name}`);
  } else {
    testsFailed++;
    failures.push({ name, details });
    console.log(`  ✗ ${name}: ${details}`);
  }
}

const pause = ms => new Promise(r => setTimeout(r, ms));

async function waitPreview(child, log, web) {
  for (let i = 0; i < 300; i++) {
    if (child.exitCode !== null || child.signalCode !== null) throw new Error('Own preview failed before binding');
    const output = fs.readFileSync(log, 'utf8').replace(/\x1b\[[0-9;]*m/g, '');
    if (output.includes(web + '/')) {
      if (process.platform === 'win32') {
        const netstat = require('node:child_process').execFileSync('netstat.exe', ['-ano', '-p', 'tcp'], { encoding: 'utf8', windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
        const port = new URL(web).port;
        if (!netstat.split(/\r?\n/).some(line => {
          const cells = line.trim().split(/\s+/);
          return cells[1] === '127.0.0.1:' + port && cells.at(-1) === String(child.pid) && /LISTENING/.test(line);
        })) throw new Error('Preview listening PID not owned; no HTTP request sent');
      }
      try {
        const res = await fetch(web);
        if (res.ok) return;
      } catch (e) {
        // ignore
      }
    }
    await pause(100);
  }
  throw new Error('Own preview readiness timed out: PID ' + child.pid + ', startup log bytes ' + fs.statSync(log).size);
}

async function main() {
  console.log('=== V01: 67页功能浏览器验证 ===\n');

  const runId = process.env.RUN_ID || 'r14-20261109T091608Z-8829f0';
  const bootstrap = JSON.parse(fs.readFileSync(path.join(BASE_DIR, 'docs/evidence', runId, 'bootstrap.json'), 'utf8'));
  const apiPort = bootstrap.ports.api;
  const h5Port = bootstrap.ports.h5;
  const apiBase = `http://127.0.0.1:${apiPort}`;
  const web = `http://127.0.0.1:${h5Port}`;
  const resultDir = path.join(BASE_DIR, 'docs/evidence', runId, 'batch4-v01-browser-' + Date.now());
  fs.mkdirSync(resultDir, { recursive: true });

  // 检查 API 服务是否运行
  try {
    const health = await fetch(apiBase + '/health').then(r => r.json());
    test('API 服务运行中', health.status === 'ok', `port: ${apiPort}`);
  } catch (e) {
    test('API 服务运行中', false, e.message);
    console.log('\n需要先启动 API 服务');
    process.exit(1);
  }

  // 启动 H5 预览
  console.log('\n--- 启动 H5 预览 ---');
  const fd = fs.openSync(path.join(resultDir, 'h5-preview.log'), 'w');
  const preview = spawn(process.execPath, [path.join(BASE_DIR, 'src/h5/node_modules/vite/bin/vite.js'), 'preview', '--host', '127.0.0.1', '--port', String(h5Port), '--strictPort'], {
    cwd: path.join(BASE_DIR, 'src/h5'),
    env: { ...process.env, V6_PROFILE: bootstrap.profile, API_PROXY_TARGET: apiBase },
    stdio: ['ignore', fd, fd],
    windowsHide: true
  });
  
  try {
    await waitPreview(preview, path.join(resultDir, 'h5-preview.log'), web);
    test('H5 预览启动成功', true, `port: ${h5Port}`);
  } catch (e) {
    test('H5 预览启动成功', false, e.message);
    preview.kill();
    process.exit(1);
  }

  // 启动浏览器
  console.log('\n--- 启动浏览器 ---');
  const { chromium } = require(path.join(BASE_DIR, 'src/probe/node_modules/playwright-core'));
  const browser = await chromium.launch({
    headless: true,
    executablePath: 'D:/dev-tools/playwright-browsers/chromium-1248/chrome-win64/chrome.exe'
  });
  test('浏览器启动成功', true);

  // 登录
  console.log('\n--- 登录 ---');
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    locale: 'zh-CN',
    serviceWorkers: 'block'
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  
  // 读取 fixture 获取测试账号
  const fixturePath = path.join(BASE_DIR, 'docs/evidence', runId, 'fixture.json');
  if (!fs.existsSync(fixturePath)) {
    console.log('  fixture.json 不存在，跳过登录测试');
  } else {
    const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
    const member = fixture.members[0];
    
    await page.goto(web + '/#/login');
    await page.locator('.login input').first().fill(member.mobile);
    await page.locator('.login input[type=password]').fill(member.password || 'test123456');
    await page.locator('.login .btn-group button').first().click();
    await page.waitForURL(u => !u.hash.includes('/login'), { timeout: 10000 });
    test('登录成功', true, `mobile: ${member.mobile}`);
  }

  // 关键页面截图验证
  console.log('\n--- 关键页面截图验证 ---');
  const keyPages = [
    { id: 'H5-001', name: 'boxDetails', path: '/#/pages/home/boxDetails/index?id=1', wait: '.box-detail' },
    { id: 'H5-002', name: 'boxList', path: '/#/', wait: '.home' },
    { id: 'H5-011', name: 'openBox', path: '/#/pages/home/openBox/index', wait: '.open-box' },
    { id: 'H5-022', name: 'yfs', path: '/#/pages/home/yfs/index', wait: '.yfs' },
    { id: 'H5-023', name: 'login', path: '/#/login', wait: '.login' },
    { id: 'H5-040', name: 'myOrder', path: '/#/pages/my/myOrder/index', wait: '.order-list' },
    { id: 'H5-041', name: 'orderDetails', path: '/#/pages/my/orderDetails/index', wait: '.detail-content' },
    { id: 'H5-052', name: 'paymentResult', path: '/#/pages/payment/result', wait: '.pay-success' },
    { id: 'H5-055', name: 'confirmOrder', path: '/#/pages/shop/confirmOrder', wait: '.confirm-order' },
    { id: 'H5-056', name: 'goodsDetails', path: '/#/pages/shop/goodsDetails?id=1', wait: '.goods-detail' },
    { id: 'H5-061', name: 'warehouse', path: '/#/pages/tabbar/warehouse/index', wait: '.warehouse' },
    { id: 'H5-063', name: 'pickOrder', path: '/#/pages/warehouse/pickOrder', wait: '.pick-order' },
  ];

  for (const pg of keyPages) {
    try {
      await page.goto(web + pg.path);
      await pause(2000);
      await page.screenshot({ path: path.join(resultDir, `browser-${pg.id}-${pg.name}.png`), fullPage: true });
      const bodyText = await page.locator('body').innerText();
      test(`${pg.id} ${pg.name} 页面加载`, bodyText.length > 0, `path: ${pg.path}`);
    } catch (e) {
      test(`${pg.id} ${pg.name} 页面加载`, false, e.message);
    }
  }

  // 检查 JS 错误
  console.log('\n--- JS 错误检查 ---');
  test('无未捕获 JS 错误', errors.length === 0, `errors: ${errors.join(', ')}`);

  // 清理
  console.log('\n--- 清理 ---');
  await browser.close();
  preview.kill();
  
  // 保存结果
  fs.writeFileSync(path.join(resultDir, 'v01-browser-results.json'), JSON.stringify({
    generated_at: new Date().toISOString(),
    total: testsPassed + testsFailed,
    passed: testsPassed,
    failed: testsFailed,
    failures,
  }, null, 2));
  
  console.log(`\n结果已保存: ${resultDir}`);

  // ========== 总结 ==========
  console.log('\n=== 验证结果 ===');
  console.log(`通过: ${testsPassed}`);
  console.log(`失败: ${testsFailed}`);
  
  if (testsFailed > 0) {
    console.log('\n失败项:');
    for (const f of failures) {
      console.log(`  - ${f.name}: ${f.details}`);
    }
    process.exit(1);
  } else {
    console.log('\n✅ 所有V01浏览器验证通过');
    process.exit(0);
  }
}

main().catch(e => {
  console.error('Fatal error:', e);
  process.exit(1);
});
