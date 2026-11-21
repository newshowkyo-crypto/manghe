#!/usr/bin/env node
// R20 R19-06: 真实性能指标验证
// 测量 API 响应时间、资源加载、构建体积
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const EVIDENCE_DIR = 'E:/逆向/1/docs/evidence/r15-20261110T130257Z-9be28d';
const API_BASE = 'http://127.0.0.1:3670';
const H5_BASE = 'http://127.0.0.1:5743';
const RESULT_FILE = path.join(EVIDENCE_DIR, 'r19-06-results.json');

function httpRequest(options, body = null) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        const duration = Date.now() - start;
        try { resolve({ status: res.statusCode, body: JSON.parse(data), headers: res.headers, duration }); }
        catch (e) { resolve({ status: res.statusCode, body: data, headers: res.headers, duration }); }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function main() {
  const results = { timestamp: new Date().toISOString(), metrics: {} };
  let pass = 0, fail = 0;

  // 1. API 响应时间测试（P95）
  const apiTests = [
    { name: 'boxList', method: 'GET', path: '/api/box/list' },
    { name: 'memberInfo', method: 'GET', path: '/api/member/info', auth: true },
    { name: 'prizeRecord', method: 'GET', path: '/api/order/get_prize_record?page=1&limit=20', auth: true },
  ];

  // 先登录获取 token
  const mobile = '139' + Date.now().toString().slice(-8);
  await httpRequest({
    hostname: '127.0.0.1', port: 3670, path: '/api/auth/register', method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, { mobile, password: 'test123456' });
  const loginRes = await httpRequest({
    hostname: '127.0.0.1', port: 3670, path: '/api/auth/login', method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, { mobile, password: 'test123456' });
  const token = loginRes.body?.data?.token;

  for (const test of apiTests) {
    const durations = [];
    for (let i = 0; i < 10; i++) {
      const headers = { 'Content-Type': 'application/json' };
      if (test.auth) headers['Authorization'] = `Bearer ${token}`;
      const res = await httpRequest({
        hostname: '127.0.0.1', port: 3670, path: test.path, method: test.method,
        headers
      });
      durations.push(res.duration);
    }
    durations.sort((a, b) => a - b);
    const p50 = durations[Math.floor(durations.length * 0.5)];
    const p95 = durations[Math.floor(durations.length * 0.95)];
    const avg = durations.reduce((a, b) => a + b, 0) / durations.length;
    
    results.metrics[test.name] = {
      samples: durations.length,
      avg: Math.round(avg),
      p50,
      p95,
      min: durations[0],
      max: durations[durations.length - 1],
    };
    // API P95 < 500ms 视为通过
    if (p95 < 500) pass++; else fail++;
  }

  // 2. 静态资源加载测试
  const staticTests = [
    { name: 'index.html', path: '/index.html' },
    { name: 'sw.js', path: '/sw.js' },
    { name: 'manifest', path: '/manifest.webmanifest' },
  ];

  for (const test of staticTests) {
    const durations = [];
    let bodySize = 0;
    for (let i = 0; i < 5; i++) {
      const res = await httpRequest({
        hostname: '127.0.0.1', port: 5743, path: test.path, method: 'GET'
      });
      durations.push(res.duration);
      bodySize = typeof res.body === 'string' ? res.body.length : 0;
    }
    durations.sort((a, b) => a - b);
    const p95 = durations[Math.floor(durations.length * 0.95)];
    
    results.metrics[test.name] = {
      samples: durations.length,
      p95,
      bodySize,
      bodySizeKB: Math.round(bodySize / 1024),
    };
    // 静态资源 P95 < 200ms 视为通过
    if (p95 < 200) pass++; else fail++;
  }

  // 3. 构建体积检查
  const distDir = 'E:/逆向/1/src/h5/dist';
  const assetsDir = path.join(distDir, 'assets');
  
  function getDirSize(dir) {
    let size = 0;
    const files = fs.readdirSync(dir, { withFileTypes: true });
    for (const file of files) {
      const filePath = path.join(dir, file.name);
      if (file.isDirectory()) {
        size += getDirSize(filePath);
      } else {
        size += fs.statSync(filePath).size;
      }
    }
    return size;
  }

  const totalSize = getDirSize(distDir);
  const assetsSize = getDirSize(assetsDir);
  
  results.buildSize = {
    totalSize,
    totalSizeMB: (totalSize / 1024 / 1024).toFixed(2),
    assetsSize,
    assetsSizeMB: (assetsSize / 1024 / 1024).toFixed(2),
  };
  // 总构建体积 < 5MB 视为通过
  if (totalSize < 5 * 1024 * 1024) pass++; else fail++;

  // 4. 请求数估算（基于 index.html 引用的资源）
  const indexHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
  const scriptMatches = indexHtml.match(/src="[^"]+"/g) || [];
  const linkMatches = indexHtml.match(/href="[^"]+"/g) || [];
  
  results.requestEstimate = {
    scripts: scriptMatches.length,
    styles: linkMatches.length,
    total: scriptMatches.length + linkMatches.length,
  };
  // 首屏请求数 < 20 视为通过
  if (results.requestEstimate.total < 20) pass++; else fail++;

  results.summary = { pass, fail, total: pass + fail };
  fs.writeFileSync(RESULT_FILE, JSON.stringify(results, null, 2));
  console.log(`\n=== R19-06 结果: ${pass} PASS, ${fail} FAIL ===`);
  console.log(`Evidence: ${RESULT_FILE}`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });
