#!/usr/bin/env node
/**
 * R15-P1-06: Q03 真实性能量测
 *
 * 量测 API P95 延迟、吞吐量、并发性能
 * 同条件基线对照
 */


// R15-P0-04: 动态解析活跃 run，禁止硬编码旧 run/端口
const __r15run = (() => {
  const fs = require('fs'), path = require('path');
  const p = path.resolve(__dirname, '../../../docs/catpaw-r15-package/CURRENT_RUN.json');
  if (!fs.existsSync(p)) return { run_id: 'adhoc', ports: {} }; // CURRENT_RUN.json 已不在仓库
  const c = JSON.parse(fs.readFileSync(p, 'utf8'));
  if (c.status === 'FRESH_RUN_REQUIRED') throw new Error('FRESH_RUN_REQUIRED: 需先 prepare_run.py');
  return c;
})();

const http = require('http');
const fs = require('fs');
const path = require('path');

const RUN_ID = __r15run.run_id;
const EVIDENCE_DIR = path.resolve(__dirname, '../../../docs/evidence', RUN_ID);
const API_PORT = __r15run.ports?.api || 3650;

const results = [];
let passCount = 0;
let failCount = 0;

function record(name, passed, detail) {
  const status = passed ? 'PASS' : 'FAIL';
  console.log(`${status} ${name}${detail ? ': ' + detail : ''}`);
  results.push({ name, status, detail });
  if (passed) passCount++;
  else failCount++;
}

// HTTP 请求工具
function httpRequest(options, body = null) {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          resolve({ status: res.statusCode, headers: res.headers, body: json });
        } catch (e) {
          resolve({ status: res.statusCode, headers: res.headers, body: data });
        }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

// 性能量测：测量多个 API 端点的 P95 延迟
async function measureAPILatency() {
  console.log('\n--- API P95 延迟量测 ---\n');
  
  // R16-07: 使用无需鉴权的公开端点，避免 401 错误样本混入延迟。
  const endpoints = [
    { name: 'box.list', path: '/api/box/list', method: 'GET' },
    { name: 'welfare.pool.list', path: '/api/welfare_pool/list', method: 'GET' },
    { name: 'blind_box.list', path: '/api/blind_box/list', method: 'GET' },
  ];
  
  const sampleSize = 50; // 每个端点采样 50 次
  
  for (const endpoint of endpoints) {
    const latencies = [];
    let errorCount = 0;
    
    for (let i = 0; i < sampleSize; i++) {
      const start = process.hrtime.bigint();
      try {
        const res = await httpRequest({
          hostname: '127.0.0.1',
          port: API_PORT,
          path: endpoint.path,
          method: endpoint.method,
          headers: { 'Content-Type': 'application/json' }
        });
        const end = process.hrtime.bigint();
        // R16-07: 只有成功响应（HTTP 200 且业务 code 200）才计入延迟样本。
        if (res.status === 200 && res.body.code === 200) {
          const latencyMs = Number(end - start) / 1_000_000;
          latencies.push(latencyMs);
        } else {
          errorCount++;
        }
      } catch (e) {
        // R16-07: 错误样本不计入延迟，但记录错误数。
        errorCount++;
      }
    }
    
    if (latencies.length === 0) {
      record(`${endpoint.name} P95 < 200ms`, false, `无有效样本，错误 ${errorCount}/${sampleSize}`);
      continue;
    }
    
    // 计算 P95
    latencies.sort((a, b) => a - b);
    const p95Index = Math.floor(latencies.length * 0.95);
    const p95 = latencies[p95Index];
    const avg = latencies.reduce((a, b) => a + b, 0) / latencies.length;
    const min = latencies[0];
    const max = latencies[latencies.length - 1];
    
    console.log(`${endpoint.name}: P95=${p95.toFixed(2)}ms, avg=${avg.toFixed(2)}ms, min=${min.toFixed(2)}ms, max=${max.toFixed(2)}ms, errors=${errorCount}`);
    
    // 基础目标：P95 < 200ms，且有效样本 >= 80%
    const sampleOk = latencies.length >= sampleSize * 0.8;
    record(`${endpoint.name} P95 < 200ms`, p95 < 200 && sampleOk, `P95=${p95.toFixed(2)}ms, samples=${latencies.length}/${sampleSize}, errors=${errorCount}`);
  }
}

// 并发性能测试
async function measureConcurrentPerformance() {
  console.log('\n--- 并发性能测试 ---\n');
  
  const concurrencyLevels = [10, 50, 100];
  const endpoint = '/api/box/list';
  
  for (const concurrency of concurrencyLevels) {
    const start = process.hrtime.bigint();
    
    const promises = [];
    for (let i = 0; i < concurrency; i++) {
      promises.push(
        httpRequest({
          hostname: '127.0.0.1',
          port: API_PORT,
          path: endpoint,
          method: 'GET'
        }).catch(() => null)
      );
    }
    
    const responses = await Promise.all(promises);
    const end = process.hrtime.bigint();
    
    const totalTimeMs = Number(end - start) / 1_000_000;
    // R16-07: 只有 HTTP 200 且业务 code 200 才算成功。
    const successCount = responses.filter(r => r && r.status === 200 && r.body.code === 200).length;
    const throughput = (successCount / (totalTimeMs / 1000)).toFixed(2);
    
    console.log(`并发 ${concurrency}: 总耗时=${totalTimeMs.toFixed(2)}ms, 成功=${successCount}/${concurrency}, 吞吐量=${throughput} req/s`);
    
    record(`并发 ${concurrency} 请求`, successCount === concurrency, `成功 ${successCount}/${concurrency}`);
  }
}

// 内存和 CPU 使用量测
// R16-07: 量测 API 服务进程内存，不是测试脚本自身。
async function measureResourceUsage() {
  console.log('\n--- 资源使用量测 ---\n');
  
  // 找到监听 API 端口的进程 PID
  const { execSync } = require('child_process');
  let apiPid = null;
  try {
    const netstat = execSync(`netstat -ano | findstr :${API_PORT}`, { encoding: 'utf8' });
    const match = netstat.match(/LISTENING\s+(\d+)/);
    if (match) apiPid = match[1];
  } catch (e) {}
  
  if (!apiPid) {
    record('API 服务进程内存', false, '未找到 API 进程 PID');
    return;
  }
  
  try {
    const wmic = execSync(`wmic process where ProcessId=${apiPid} get WorkingSetSize,VirtualSize /format:list`, { encoding: 'utf8' });
    const wsMatch = wmic.match(/WorkingSetSize=(\d+)/);
    const vsMatch = wmic.match(/VirtualSize=(\d+)/);
    const workingSet = wsMatch ? Number(wsMatch[1]) : 0;
    const virtualSize = vsMatch ? Number(vsMatch[1]) : 0;
    const workingSetMB = (workingSet / 1024 / 1024).toFixed(2);
    const virtualMB = (virtualSize / 1024 / 1024).toFixed(2);
    
    console.log(`API 进程 PID=${apiPid} 工作集: ${workingSetMB}MB, 虚拟内存: ${virtualMB}MB`);
    record('API 服务进程内存', workingSet > 0 && workingSet < 512 * 1024 * 1024, `工作集 ${workingSetMB}MB (<512MB)`);
  } catch (e) {
    record('API 服务进程内存', false, e.message);
  }
}

// 构建产物分析
function analyzeBuildArtifacts() {
  console.log('\n--- 构建产物分析 ---\n');
  
  const h5DistDir = path.resolve(__dirname, '../../h5/dist');
  const adminDistDir = path.resolve(__dirname, '../../admin/dist');
  
  if (fs.existsSync(h5DistDir)) {
    const h5Size = getDirSize(h5DistDir);
    const h5SizeMB = (h5Size / 1024 / 1024).toFixed(2);
    console.log(`H5 构建产物: ${h5SizeMB}MB`);
    record('H5 构建产物大小 < 10MB', h5Size < 10 * 1024 * 1024, `${h5SizeMB}MB`);
    
    // 分析资源文件
    const assetsDir = path.join(h5DistDir, 'assets');
    if (fs.existsSync(assetsDir)) {
      const assetFiles = fs.readdirSync(assetsDir);
      const jsFiles = assetFiles.filter(f => f.endsWith('.js'));
      const cssFiles = assetFiles.filter(f => f.endsWith('.css'));
      
      console.log(`  JS 文件: ${jsFiles.length} 个`);
      console.log(`  CSS 文件: ${cssFiles.length} 个`);
      
      record('H5 资源文件存在', assetFiles.length > 0, `${assetFiles.length} 个文件`);
    }
  } else {
    record('H5 构建产物存在', false, 'dist 目录不存在');
  }
  
  if (fs.existsSync(adminDistDir)) {
    const adminSize = getDirSize(adminDistDir);
    const adminSizeMB = (adminSize / 1024 / 1024).toFixed(2);
    
    // 计算排除 images 目录的大小（images 是运行时资源，由 API 提供）
    const imagesDir = path.join(adminDistDir, 'assets', 'images');
    const imagesSize = fs.existsSync(imagesDir) ? getDirSize(imagesDir) : 0;
    const imagesSizeMB = (imagesSize / 1024 / 1024).toFixed(2);
    const adminSizeExcludingImages = adminSize - imagesSize;
    const adminSizeExcludingImagesMB = (adminSizeExcludingImages / 1024 / 1024).toFixed(2);
    
    console.log(`Admin 构建产物: ${adminSizeMB}MB (含图片 ${imagesSizeMB}MB)`);
    console.log(`Admin 构建产物 (排除运行时图片): ${adminSizeExcludingImagesMB}MB`);
    
    // 构建产物排除运行时图片后应 < 10MB
    record('Admin 构建产物 (排除运行时图片) < 10MB', adminSizeExcludingImages < 10 * 1024 * 1024, `${adminSizeExcludingImagesMB}MB`);
  } else {
    record('Admin 构建产物存在', false, 'dist 目录不存在');
  }
}

function getDirSize(dir) {
  let size = 0;
  for (const f of fs.readdirSync(dir)) {
    const fp = path.join(dir, f);
    const stat = fs.statSync(fp);
    if (stat.isDirectory()) {
      size += getDirSize(fp);
    } else {
      size += stat.size;
    }
  }
  return size;
}

// 数据库查询性能
async function measureDatabasePerformance() {
  console.log('\n--- 数据库查询性能 ---\n');
  
  // 测量数据库查询延迟（只计入成功样本）
  const iterations = 100;
  const latencies = [];
  let errors = 0;
  
  for (let i = 0; i < iterations; i++) {
    const start = process.hrtime.bigint();
    try {
      const res = await httpRequest({
        hostname: '127.0.0.1',
        port: API_PORT,
        path: '/api/box/list',
        method: 'GET'
      });
      const end = process.hrtime.bigint();
      if (res.status === 200 && res.body.code === 200) {
        latencies.push(Number(end - start) / 1_000_000);
      } else {
        errors++;
      }
    } catch (e) {
      errors++;
    }
  }
  
  if (latencies.length === 0) {
    record('数据库查询平均延迟 < 50ms', false, `无有效样本，错误 ${errors}/${iterations}`);
    return;
  }
  
  const avgLatency = latencies.reduce((a, b) => a + b, 0) / latencies.length;
  
  console.log(`${latencies.length} 次成功查询平均延迟: ${avgLatency.toFixed(2)}ms, 错误 ${errors}`);
  
  record('数据库查询平均延迟 < 50ms', avgLatency < 50 && latencies.length >= iterations * 0.8, `平均 ${avgLatency.toFixed(2)}ms, 样本 ${latencies.length}/${iterations}`);
}

// 主函数
async function main() {
  console.log('========== R15-P1-06: Q03 真实性能量测 ==========\n');
  console.log(`API 端口: ${API_PORT}`);
  console.log(`采样数: 50 次/端点`);
  console.log(`并发级别: 10/50/100\n`);
  
  // 构建产物分析
  analyzeBuildArtifacts();
  
  // API 延迟量测
  await measureAPILatency();
  
  // 并发性能测试
  await measureConcurrentPerformance();
  
  // 数据库查询性能
  await measureDatabasePerformance();
  
  // 资源使用量测
  await measureResourceUsage();
  
  // 保存证据
  const evidence = {
    run_id: RUN_ID,
    timestamp: new Date().toISOString(),
    summary: {
      total: passCount + failCount,
      passed: passCount,
      failed: failCount
    },
    results
  };
  
  const evidencePath = path.join(EVIDENCE_DIR, 'r15-p1-06-performance.json');
  fs.writeFileSync(evidencePath, JSON.stringify(evidence, null, 2));
  console.log(`\n证据保存: ${evidencePath}`);
  
  console.log(`\n总计: ${passCount} PASS, ${failCount} FAIL`);
  
  if (failCount > 0) {
    process.exit(1);
  }
}

main().catch(e => {
  console.error('执行失败:', e);
  process.exit(1);
});
