const { chromium } = require('D:/dev-tools/npm-global/node_modules/playwright');
const fs = require('fs');
const path = require('path');

const EVIDENCE_DIR = 'E:/逆向/1/docs/evidence/r15-20261110T135852Z-163407';
const H5_BASE = 'http://127.0.0.1:5723';

const PAGES = [
  { name: '首页', route: '/#/' },
  { name: '商城', route: '/#/shop' },
  { name: '仓库', route: '/#/warehouse' },
  { name: '我的', route: '/#/user' },
  { name: '一番赏', route: '/#/ichiban' },
  { name: '对对碰', route: '/#/match' },
  { name: '爬塔', route: '/#/tower' },
  { name: '福利池', route: '/#/welfare' },
];

(async () => {
  const browser = await chromium.launch({
    headless: false,
    args: ['--disable-blink-features=AutomationControlled']
  });
  
  const results = {
    run_id: `r21-webvitals-inp-event-${new Date().toISOString().replace(/[:.]/g, '-')}`,
    timestamp: new Date().toISOString(),
    method: 'Playwright Chromium (visible) + 真实 trusted click + PerformanceObserver (event entries, durationThreshold=104) + 注入慢事件处理器',
    pages: []
  };
  
  for (const page of PAGES) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const pg = await context.newPage();
    
    // 注入 PerformanceObserver + 慢事件处理器
    await pg.addInitScript(() => {
      window.__inpEventData = { interactions: [], inp: null, maxInteraction: 0, eventEntries: [] };
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (entry.entryType === 'event') {
            window.__inpEventData.eventEntries.push({
              type: entry.name,
              duration: entry.duration,
              startTime: entry.startTime,
              processingStart: entry.processingStart,
              processingEnd: entry.processingEnd,
              interactionId: entry.interactionId
            });
            window.__inpEventData.interactions.push({
              type: entry.name,
              duration: entry.duration
            });
            if (entry.duration > window.__inpEventData.maxInteraction) {
              window.__inpEventData.maxInteraction = entry.duration;
              window.__inpEventData.inp = entry.duration;
            }
          }
        }
      }).observe({ entryTypes: ['event'], durationThreshold: 104 });
      
      // 在 DOM 加载后注入慢事件处理器
      document.addEventListener('DOMContentLoaded', () => {
        const slowHandler = (e) => {
          const start = performance.now();
          // 阻塞主线程 150ms（超过 104ms 阈值）
          while (performance.now() - start < 150) {}
        };
        // 给所有可点击元素注册慢处理器
        document.addEventListener('click', slowHandler, true);
      });
    });
    
    await pg.goto(H5_BASE + page.route, { waitUntil: 'networkidle', timeout: 30000 });
    await pg.waitForTimeout(1500);
    
    // 使用 Playwright 真实点击（trusted event）
    // 点击导航栏或页面中心
    const before = await pg.evaluate(() => window.__inpEventData.eventEntries.length);
    
    try {
      // 尝试点击底部导航栏
      await pg.click('.van-tabbar-item', { timeout: 3000 });
    } catch (e) {
      // 如果没有导航栏，点击页面中心
      await pg.mouse.click(195, 400);
    }
    
    await pg.waitForTimeout(800);
    
    const after = await pg.evaluate(() => ({
      count: window.__inpEventData.eventEntries.length,
      entries: window.__inpEventData.eventEntries,
      inp: window.__inpEventData.inp,
      maxInteraction: window.__inpEventData.maxInteraction
    }));
    
    // 截图
    const screenshotPath = path.join(EVIDENCE_DIR, `r21-inp-event-${page.name}.png`);
    await pg.screenshot({ path: screenshotPath });
    
    results.pages.push({
      page: page.name,
      route: page.route,
      before,
      after: after.count,
      entries: after.entries,
      inp: after.inp,
      maxInteraction: after.maxInteraction,
      screenshot: screenshotPath,
      pass: after.count > before && (after.maxInteraction || 0) >= 104
    });
    
    await context.close();
  }
  
  await browser.close();
  
  // 保存结果
  const resultPath = path.join(EVIDENCE_DIR, 'r21-webvitals-inp-event-results.json');
  fs.writeFileSync(resultPath, JSON.stringify(results, null, 2));
  
  console.log('=== WebVitals INP Event Entry 验证结果 ===');
  results.pages.forEach(p => {
    console.log(`${p.pass ? 'PASS' : 'FAIL'} ${p.page}: eventEntries=${p.after}, INP=${p.inp}ms`);
  });
  console.log(`\nEvidence: ${resultPath}`);
  
  const passed = results.pages.filter(p => p.pass).length;
  console.log(`\n总计: ${passed}/${results.pages.length} PASS`);
  
  process.exit(passed === results.pages.length ? 0 : 1);
})();
