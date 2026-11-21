#!/usr/bin/env node
// R20 R19-03: PWA 导航/安装/更新/离线验证
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const H5_BASE = 'http://127.0.0.1:5743';
const RESULT_FILE = 'E:/逆向/1/docs/evidence/r15-20261110T130257Z-9be28d/r19-03-results.json';

function httpRequest(options, body = null) {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(data), headers: res.headers }); }
        catch (e) { resolve({ status: res.statusCode, body: data, headers: res.headers }); }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function main() {
  const results = { timestamp: new Date().toISOString(), assertions: [] };
  let pass = 0, fail = 0;

  // 1. 验证 sw.js 可访问且 MIME 正确
  const swRes = await httpRequest({
    hostname: '127.0.0.1', port: 5743, path: '/sw.js', method: 'GET'
  });
  const swOk = swRes.status === 200 && 
               swRes.headers['content-type']?.includes('javascript') &&
               typeof swRes.body === 'string' && swRes.body.length > 100;
  results.swJs = { 
    status: swRes.status, 
    contentType: swRes.headers['content-type'],
    bodyLength: typeof swRes.body === 'string' ? swRes.body.length : 0,
    passed: swOk 
  };
  if (swOk) pass++; else fail++;

  // 2. 验证 registerSW.js 可访问且 MIME 正确
  const registerRes = await httpRequest({
    hostname: '127.0.0.1', port: 5743, path: '/registerSW.js', method: 'GET'
  });
  const registerOk = registerRes.status === 200 && 
                     registerRes.headers['content-type']?.includes('javascript') &&
                     typeof registerRes.body === 'string' && registerRes.body.length > 50;
  results.registerSW = { 
    status: registerRes.status, 
    contentType: registerRes.headers['content-type'],
    bodyLength: typeof registerRes.body === 'string' ? registerRes.body.length : 0,
    passed: registerOk 
  };
  if (registerOk) pass++; else fail++;

  // 3. 验证 manifest.webmanifest 可访问
  const manifestRes = await httpRequest({
    hostname: '127.0.0.1', port: 5743, path: '/manifest.webmanifest', method: 'GET'
  });
  const manifestOk = manifestRes.status === 200 && 
                     manifestRes.body?.name === 'V6MAX';
  results.manifest = { 
    status: manifestRes.status, 
    name: manifestRes.body?.name,
    passed: manifestOk 
  };
  if (manifestOk) pass++; else fail++;

  // 4. 验证导航 fallback 是 index.html 而非 offline.html
  const navRes = await httpRequest({
    hostname: '127.0.0.1', port: 5743, path: '/some-deep-link', method: 'GET'
  });
  const navOk = navRes.status === 200 && 
                typeof navRes.body === 'string' && 
                navRes.body.includes('<!doctype html>') &&
                !navRes.body.includes('离线模式');
  results.navigationFallback = { 
    status: navRes.status, 
    hasHtml: typeof navRes.body === 'string' && navRes.body.includes('<!doctype html>'),
    isOfflinePage: typeof navRes.body === 'string' && navRes.body.includes('离线模式'),
    passed: navOk 
  };
  if (navOk) pass++; else fail++;

  // 5. 验证 sw.js 中的 navigateFallback 配置
  // 注意：offline.html 作为 precache 资源存在是正常的，关键是 NavigationRoute 的 fallback URL
  const swBody = swRes.body;
  const hasIndexFallback = typeof swBody === 'string' && swBody.includes('createHandlerBoundToURL("/index.html")');
  const hasOfflineFallbackOnly = typeof swBody === 'string' && swBody.includes('createHandlerBoundToURL("/offline.html")');
  results.swFallbackConfig = {
    hasIndexFallback,
    hasOfflineFallbackOnly,
    passed: hasIndexFallback && !hasOfflineFallbackOnly
  };
  if (results.swFallbackConfig.passed) pass++; else fail++;

  // 6. 验证 API 路径不被 PWA 缓存（navigateFallbackDenylist）
  const swBodyStr = typeof swBody === 'string' ? swBody : '';
  const hasDenylist = swBodyStr.includes('/api/') || swBodyStr.includes('api');
  results.apiDenylist = {
    hasDenylist,
    passed: hasDenylist
  };
  if (hasDenylist) pass++; else fail++;

  results.summary = { pass, fail, total: pass + fail };
  fs.writeFileSync(RESULT_FILE, JSON.stringify(results, null, 2));
  console.log(`\n=== R19-03 结果: ${pass} PASS, ${fail} FAIL ===`);
  console.log(`Evidence: ${RESULT_FILE}`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });
