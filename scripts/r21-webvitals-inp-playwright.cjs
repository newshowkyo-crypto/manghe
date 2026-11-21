#!/usr/bin/env node
// R20 R19-06: WebVitals 真实用户交互验证
// 使用 Playwright 启动真实可见 Chromium 浏览器，模拟真实用户交互测量 LCP/CLS/INP
// 使用 first-input 和 event 条目计算 INP
const { chromium } = require('D:\\dev-tools\\npm-global\\node_modules\\playwright');
const fs = require('node:fs');
const path = require('node:path');

const EVIDENCE_DIR = 'E:/逆向/1/docs/evidence/r15-20261110T135852Z-163407';
const H5_BASE = 'http://127.0.0.1:5723';
const RESULT_FILE = path.join(EVIDENCE_DIR, 'r21-webvitals-inp-results.json');

const PAGES = [
  { name: '首页', route: '/#/', interactions: 3 },
  { name: '商城', route: '/#/shop', interactions: 2 },
  { name: '仓库', route: '/#/warehouse', interactions: 2 },
  { name: '我的', route: '/#/my', interactions: 3 },
  { name: '一番赏', route: '/#/gameplay/yfs', interactions: 2 },
  { name: '对对碰', route: '/#/gameplay/ddp', interactions: 2 },
  { name: '爬塔', route: '/#/gameplay/pt', interactions: 2 },
  { name: '福利池', route: '/#/gameplay/welfarePool', interactions: 2 },
];

async function measurePage(browser, page) {
  const result = { name: page.name, route: page.route, timestamp: new Date().toISOString() };
  
  try {
    // 创建新页面（可见）
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 3,
      isMobile: true,
      hasTouch: true,
    });
    
    const pg = await context.newPage();
    
    // 注入 PerformanceObserver 脚本（在页面加载前）
    await pg.addInitScript(() => {
      window.__inpData = { 
        interactions: [], 
        inp: null, 
        maxInteraction: 0,
        firstInputEntries: [],
        eventEntries: []
      };
      window.__lcpData = { entries: [] };
      window.__clsData = { entries: [], value: 0 };
      
      // 监听 first-input 条目（总是触发）
      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            window.__inpData.firstInputEntries.push({
              name: entry.name,
              duration: entry.duration,
              startTime: entry.startTime,
              processingStart: entry.processingStart,
              processingEnd: entry.processingEnd
            });
            window.__inpData.interactions.push({
              entryType: entry.entryType,
              name: entry.name,
              duration: entry.duration,
              startTime: entry.startTime
            });
            if (entry.duration > window.__inpData.maxInteraction) {
              window.__inpData.maxInteraction = entry.duration;
              window.__inpData.inp = entry.duration;
            }
          }
        }).observe({ entryTypes: ['first-input'] });
      } catch (e) {}
      
      // 监听 event 条目（长时间交互时触发）
      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            window.__inpData.eventEntries.push({
              name: entry.name,
              duration: entry.duration,
              startTime: entry.startTime,
              processingStart: entry.processingStart,
              processingEnd: entry.processingEnd
            });
            window.__inpData.interactions.push({
              entryType: entry.entryType,
              name: entry.name,
              duration: entry.duration,
              startTime: entry.startTime
            });
            if (entry.duration > window.__inpData.maxInteraction) {
              window.__inpData.maxInteraction = entry.duration;
              window.__inpData.inp = entry.duration;
            }
          }
        }).observe({ entryTypes: ['event'] });
      } catch (e) {}
      
      // 监听 LCP
      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            window.__lcpData.entries.push({
              startTime: entry.startTime,
              size: entry.size,
              element: entry.element?.tagName
            });
          }
        }).observe({ entryTypes: ['largest-contentful-paint'] });
      } catch (e) {}
      
      // 监听 CLS
      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if (!entry.hadRecentInput) {
              window.__clsData.value += entry.value;
              window.__clsData.entries.push({
                value: entry.value,
                startTime: entry.startTime
              });
            }
          }
        }).observe({ entryTypes: ['layout-shift'] });
      } catch (e) {}
    });
    
    // 导航到目标页面
    console.log(`  Navigating to ${page.name}...`);
    await pg.goto(H5_BASE + page.route, { waitUntil: 'networkidle', timeout: 30000 });
    await pg.waitForTimeout(2000);
    
    // 验证页面可见性
    const visibilityState = await pg.evaluate(() => document.visibilityState);
    result.visibilityState = visibilityState;
    
    // 执行多次真实用户交互
    console.log(`  Performing ${page.interactions} interactions...`);
    for (let i = 0; i < page.interactions; i++) {
      // 1. 点击交互 - 点击页面上的可点击元素
      const clickableElements = await pg.$$('a, button, .van-button, .box-card, .ddp-card, .van-tabbar-item');
      if (clickableElements.length > 0) {
        const targetIndex = i % clickableElements.length;
        const target = clickableElements[targetIndex];
        try {
          // 使用 delay 选项模拟长时间按住（触发 event 条目）
          await target.click({ delay: 80, timeout: 5000 });
          await pg.waitForTimeout(100);
        } catch (e) {
          // 元素可能不可点击，忽略
        }
      }
      
      // 2. 触摸交互
      const body = await pg.$('body');
      if (body) {
        const bbox = await body.boundingBox();
        if (bbox) {
          await pg.touchscreen.tap(bbox.x + bbox.width / 2, bbox.y + bbox.height / 2);
          await pg.waitForTimeout(50);
        }
      }
      
      // 3. 键盘输入
      const inputFields = await pg.$$('input, textarea');
      if (inputFields.length > 0) {
        try {
          await inputFields[0].click({ timeout: 3000 });
          await inputFields[0].fill('test input');
          await pg.waitForTimeout(50);
        } catch (e) {}
      }
      
      // 4. 滚动
      await pg.evaluate(() => window.scrollTo(0, 100));
      await pg.waitForTimeout(20);
      await pg.evaluate(() => window.scrollTo(0, 0));
      
      await pg.waitForTimeout(200);
    }
    
    // 等待所有交互完成并渲染
    await pg.waitForTimeout(1000);
    
    // 收集性能数据
    console.log(`  Collecting performance data...`);
    const perf = await pg.evaluate(() => ({
      inp: window.__inpData || { interactions: [], inp: null, maxInteraction: 0 },
      lcp: window.__lcpData || { entries: [] },
      cls: window.__clsData || { entries: [], value: 0 },
      navigation: performance.getEntriesByType('navigation')[0] ? {
        domContentLoaded: performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd,
        loadEvent: performance.getEntriesByType('navigation')[0].loadEventEnd,
        duration: performance.getEntriesByType('navigation')[0].duration
      } : null,
      paintEntries: performance.getEntriesByType('paint').map(e => ({name: e.name, startTime: e.startTime})),
      lcpEntries: performance.getEntriesByType('largest-contentful-paint').map(e => ({startTime: e.startTime, size: e.size})),
      layoutShiftEntries: performance.getEntriesByType('layout-shift').map(e => ({value: e.value, startTime: e.startTime, hadRecentInput: e.hadRecentInput})),
      eventEntries: performance.getEntriesByType('event').map(e => ({
        name: e.name,
        duration: e.duration,
        startTime: e.startTime,
        processingStart: e.processingStart,
        processingEnd: e.processingEnd
      })),
      firstInputEntries: performance.getEntriesByType('first-input').map(e => ({
        name: e.name,
        duration: e.duration,
        startTime: e.startTime,
        processingStart: e.processingStart,
        processingEnd: e.processingEnd
      })),
      now: performance.now(),
      visibilityState: document.visibilityState,
      readyState: document.readyState
    }));
    
    result.inp = perf.inp?.inp || null;
    result.maxInteraction = perf.inp?.maxInteraction || 0;
    result.interactions = perf.inp?.interactions || [];
    result.firstInputEntries = perf.inp?.firstInputEntries || [];
    result.eventEntries = perf.inp?.eventEntries || [];
    result.lcpEntries = perf.lcp?.entries || [];
    result.cls = perf.cls?.value || 0;
    result.clsEntries = perf.cls?.entries || [];
    result.navigation = perf.navigation;
    result.paintEntries = perf.paintEntries || [];
    result.visibilityState = perf.visibilityState;
    result.readyState = perf.readyState;
    
    // 计算 LCP
    if (result.lcpEntries.length > 0) {
      result.lcp = result.lcpEntries[result.lcpEntries.length - 1].startTime;
    } else {
      const maxPaint = result.paintEntries.reduce((max, e) => Math.max(max, e.startTime), 0);
      result.lcp = maxPaint > 0 ? maxPaint : null;
    }
    
    // 判定标准
    // INP < 200ms 为良好（使用 first-input 或 event 条目）
    result.inpPass = result.inp !== null && result.inp < 200;
    // LCP < 2500ms 为良好
    result.lcpPass = result.lcp !== null && result.lcp < 2500;
    // CLS < 0.1 为良好
    result.clsPass = result.cls < 0.1;
    
    result.pass = result.inpPass && result.lcpPass && result.clsPass;
    
    // 记录数据质量
    result.dataQuality = {
      hasInpData: result.interactions.length > 0,
      hasFirstInputData: result.firstInputEntries.length > 0,
      hasEventData: result.eventEntries.length > 0,
      hasLcpData: result.lcpEntries.length > 0,
      hasClsData: result.clsEntries.length > 0,
      interactionCount: result.interactions.length
    };
    
    console.log(`  ${result.pass ? 'PASS' : 'FAIL'} ${page.name} INP=${result.inp !== null ? result.inp.toFixed(0) + 'ms' : 'N/A'} LCP=${result.lcp !== null ? result.lcp.toFixed(0) + 'ms' : 'N/A'} CLS=${result.cls.toFixed(3)} interactions=${result.interactions.length} firstInput=${result.firstInputEntries.length} event=${result.eventEntries.length} visibility=${result.visibilityState}`);
    
    await context.close();
    
  } catch (e) {
    result.error = e.message;
    result.pass = false;
    console.log(`  FAIL ${page.name} - ${e.message}`);
  }
  
  return result;
}

async function main() {
  console.log('=== R20 R19-06: WebVitals 真实用户交互验证 (Playwright) ===');
  console.log(`Evidence: ${EVIDENCE_DIR}`);
  console.log(`Pages: ${PAGES.length}`);
  console.log('');
  
  let browser;
  try {
    // 使用 Playwright 内置 Chromium（真实可见浏览器）
    browser = await chromium.launch({
      headless: false, // 非 headless 模式，页面可见
      channel: undefined, // 使用 Playwright 内置 Chromium
      args: ['--disable-blink-features=AutomationControlled']
    });
    
    console.log('Browser launched: Playwright Chromium (visible mode)');
    console.log('');
    
    const results = [];
    let pass = 0, fail = 0;
    
    for (const page of PAGES) {
      const result = await measurePage(browser, page);
      results.push(result);
      if (result.pass) pass++; else fail++;
    }
    
    const summary = {
      timestamp: new Date().toISOString(),
      run_id: 'r15-20261110T135852Z-163407',
      total: PAGES.length,
      pass,
      fail,
      methodology: 'Playwright Chromium (visible) with real user interactions and PerformanceObserver (first-input + event)',
      browser: 'Playwright Chromium',
      headless: false,
      pages: results
    };
    
    fs.writeFileSync(RESULT_FILE, JSON.stringify(summary, null, 2));
    console.log(`\n=== R19-06 WebVitals 结果: ${pass} PASS, ${fail} FAIL ===`);
    console.log(`Evidence: ${RESULT_FILE}`);
    
    process.exit(fail > 0 ? 1 : 0);
    
  } catch (e) {
    console.error('Failed to launch browser:', e.message);
    process.exit(1);
  } finally {
    if (browser) {
      await browser.close();
    }
  }
}

main().catch(e => { console.error(e); process.exit(1); });
