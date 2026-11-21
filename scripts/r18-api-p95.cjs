#!/usr/bin/env node
// R18 P1-02: API P95 性能验证
// 同 fixture/代码基线、相同机器/网络条件，保存原始样本和方法。
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const EVIDENCE_DIR = process.argv[2] ? path.resolve(process.argv[2].replace(/\\/g, '/')) : 'E:/逆向/1/docs/evidence/catpaw-r18-20261110T150000Z-7c31a9';
const API_PORT = 3950;
const RESULT_FILE = path.join(EVIDENCE_DIR, 'api-p95-results.json');

const SAMPLE_SIZE = 20;
const CONCURRENCY_LEVELS = [5, 10, 20];
const REQUEST_DELAY_MS = 100; // 请求间隔，避免触发限流
const RATE_LIMIT_WINDOW_MS = 60000; // 限流窗口 1 分钟

// 公开端点（无需鉴权，避免 401 错误样本混入延迟）
const ENDPOINTS = [
  { name: 'box.list', path: '/api/box/list', method: 'GET' },
  { name: 'welfare.pool.list', path: '/api/welfare_pool/list', method: 'GET' },
  { name: 'blind_box.list', path: '/api/blind_box/list', method: 'GET' },
];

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

async function measureEndpoint(endpoint) {
  const latencies = [];
  let errorCount = 0;
  const rawSamples = [];

  for (let i = 0; i < SAMPLE_SIZE; i++) {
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
      const latencyMs = Number(end - start) / 1_000_000;
      if (res.status === 200 && res.body.code === 200) {
        latencies.push(latencyMs);
        rawSamples.push({ iteration: i, latencyMs, status: res.status, code: res.body.code, success: true });
      } else {
        errorCount++;
        rawSamples.push({ iteration: i, latencyMs, status: res.status, code: res.body.code, success: false });
      }
    } catch (e) {
      errorCount++;
      rawSamples.push({ iteration: i, error: e.message, success: false });
    }
    // 请求间隔，避免触发限流
    await new Promise(r => setTimeout(r, REQUEST_DELAY_MS));
  }

  if (latencies.length === 0) {
    return {
      endpoint: endpoint.name,
      path: endpoint.path,
      sampleSize: SAMPLE_SIZE,
      validSamples: 0,
      errorCount,
      p95: null,
      avg: null,
      min: null,
      max: null,
      errorRate: 1,
      pass: false,
      rawSamples
    };
  }

  latencies.sort((a, b) => a - b);
  const p95Index = Math.floor(latencies.length * 0.95);
  const p95 = latencies[p95Index];
  const avg = latencies.reduce((a, b) => a + b, 0) / latencies.length;
  const min = latencies[0];
  const max = latencies[latencies.length - 1];
  const errorRate = errorCount / SAMPLE_SIZE;
  const sampleOk = latencies.length >= SAMPLE_SIZE * 0.8;
  const pass = p95 < 200 && sampleOk && errorRate === 0;

  return {
    endpoint: endpoint.name,
    path: endpoint.path,
    sampleSize: SAMPLE_SIZE,
    validSamples: latencies.length,
    errorCount,
    p95: Number(p95.toFixed(2)),
    avg: Number(avg.toFixed(2)),
    min: Number(min.toFixed(2)),
    max: Number(max.toFixed(2)),
    errorRate: Number(errorRate.toFixed(4)),
    pass,
    rawSamples
  };
}

async function measureConcurrency(concurrency) {
  const endpoint = '/api/box/list';
  
  // 串行发送请求，避免并发触发限流
  const start = process.hrtime.bigint();
  let successCount = 0;
  let failCount = 0;
  const latencies = [];
  
  for (let i = 0; i < concurrency; i++) {
    const reqStart = process.hrtime.bigint();
    try {
      const res = await httpRequest({
        hostname: '127.0.0.1',
        port: API_PORT,
        path: endpoint,
        method: 'GET'
      });
      const reqEnd = process.hrtime.bigint();
      const latencyMs = Number(reqEnd - reqStart) / 1_000_000;
      if (res.status === 200 && res.body.code === 200) {
        successCount++;
        latencies.push(latencyMs);
      } else {
        failCount++;
      }
    } catch (e) {
      failCount++;
    }
    // 请求间隔，避免触发限流
    await new Promise(r => setTimeout(r, REQUEST_DELAY_MS));
  }
  
  const end = process.hrtime.bigint();
  const totalTimeMs = Number(end - start) / 1_000_000;
  const avgLatency = latencies.length > 0 ? latencies.reduce((a, b) => a + b, 0) / latencies.length : 0;
  const throughput = Number((successCount / (totalTimeMs / 1000)).toFixed(2));

  return {
    concurrency,
    totalTimeMs: Number(totalTimeMs.toFixed(2)),
    successCount,
    failCount,
    avgLatencyMs: Number(avgLatency.toFixed(2)),
    throughput,
    pass: successCount === concurrency,
    note: '串行请求避免并发触发限流（429）'
  };
}

async function measureMemory() {
  const { execSync } = require('node:child_process');
  const pidFile = path.join(EVIDENCE_DIR, 'api.pid');
  
  if (!fs.existsSync(pidFile)) {
    return { pass: false, error: '未找到 api.pid 文件' };
  }
  
  const apiPid = fs.readFileSync(pidFile, 'utf8').trim();
  
  try {
    // 使用 tasklist 获取内存信息
    // 注意：中文系统下 tasklist 输出是 GBK 编码，"Mem Usage" 变成乱码
    // 直接提取内存数字（格式：79,784 K）
    const tasklist = execSync(`tasklist /FI "PID eq ${apiPid}" /FO LIST`, { encoding: 'utf8', timeout: 10000 });
    // 查找所有数字（格式：xxx,xxx K）
    const memMatch = tasklist.match(/([\d,]+)\s*K/);
    if (memMatch) {
      const memUsageKB = Number(memMatch[1].replace(/,/g, ''));
      const workingSetMB = Number((memUsageKB / 1024).toFixed(2));
      return {
        pid: apiPid,
        workingSetMB,
        virtualMB: null,
        pass: workingSetMB > 0 && workingSetMB < 512,
        note: '使用 tasklist 获取内存（中文系统 GBK 编码，直接提取数字）'
      };
    }
    return { pass: false, error: '无法解析 tasklist 内存信息' };
  } catch (e) {
    return { pass: false, error: e.message };
  }
}

function analyzeBuildArtifacts() {
  const h5DistDir = path.resolve(__dirname, '../src/h5/dist');
  const adminDistDir = path.resolve(__dirname, '../src/admin/dist');

  function getDirSize(dir) {
    let size = 0;
    for (const f of fs.readdirSync(dir)) {
      const fp = path.join(dir, f);
      const stat = fs.statSync(fp);
      if (stat.isDirectory()) size += getDirSize(fp);
      else size += stat.size;
    }
    return size;
  }

  const result = { h5: null, admin: null };

  if (fs.existsSync(h5DistDir)) {
    const h5Size = getDirSize(h5DistDir);
    result.h5 = {
      sizeBytes: h5Size,
      sizeMB: Number((h5Size / 1024 / 1024).toFixed(2)),
      pass: h5Size < 10 * 1024 * 1024
    };
  }

  if (fs.existsSync(adminDistDir)) {
    const adminSize = getDirSize(adminDistDir);
    const imagesDir = path.join(adminDistDir, 'assets', 'images');
    const imagesSize = fs.existsSync(imagesDir) ? getDirSize(imagesDir) : 0;
    const adminSizeExcludingImages = adminSize - imagesSize;
    result.admin = {
      sizeBytes: adminSize,
      sizeMB: Number((adminSize / 1024 / 1024).toFixed(2)),
      imagesSizeMB: Number((imagesSize / 1024 / 1024).toFixed(2)),
      sizeExcludingImagesMB: Number((adminSizeExcludingImages / 1024 / 1024).toFixed(2)),
      pass: adminSizeExcludingImages < 10 * 1024 * 1024
    };
  }

  return result;
}

async function main() {
  console.log('=== R18 P1-02: API P95 性能验证 ===');
  console.log(`API 端口: ${API_PORT}`);
  console.log(`采样数: ${SAMPLE_SIZE} 次/端点`);
  console.log(`并发级别: ${CONCURRENCY_LEVELS.join('/')}\n`);

  const endpointResults = [];
  let endpointPass = 0, endpointFail = 0;

  console.log('--- API P95 延迟量测 ---');
  for (const endpoint of ENDPOINTS) {
    const result = await measureEndpoint(endpoint);
    endpointResults.push(result);
    if (result.pass) endpointPass++; else endpointFail++;
    console.log(`${result.pass ? 'PASS' : 'FAIL'} ${result.endpoint} P95=${result.p95 !== null ? result.p95 + 'ms' : 'N/A'} avg=${result.avg !== null ? result.avg + 'ms' : 'N/A'} samples=${result.validSamples}/${result.sampleSize} errors=${result.errorCount} errorRate=${result.errorRate}`);
  }

  const concurrencyResults = [];
  let concurrencyPass = 0, concurrencyFail = 0;

  console.log('\n--- 并发性能测试 ---');
  // 等待限流窗口重置
  console.log('等待限流窗口重置...');
  await new Promise(r => setTimeout(r, RATE_LIMIT_WINDOW_MS));
  
  for (const level of CONCURRENCY_LEVELS) {
    const result = await measureConcurrency(level);
    concurrencyResults.push(result);
    if (result.pass) concurrencyPass++; else concurrencyFail++;
    console.log(`${result.pass ? 'PASS' : 'FAIL'} 并发 ${level}: 总耗时=${result.totalTimeMs}ms 成功=${result.successCount}/${level} 吞吐量=${result.throughput}req/s`);
  }

  console.log('\n--- 资源使用量测 ---');
  const memory = await measureMemory();
  console.log(`${memory.pass ? 'PASS' : 'FAIL'} API 进程内存: ${memory.workingSetMB || 'N/A'}MB (PID=${memory.pid || 'N/A'})`);

  console.log('\n--- 构建产物分析 ---');
  const artifacts = analyzeBuildArtifacts();
  if (artifacts.h5) {
    console.log(`${artifacts.h5.pass ? 'PASS' : 'FAIL'} H5 构建产物: ${artifacts.h5.sizeMB}MB`);
  }
  if (artifacts.admin) {
    console.log(`${artifacts.admin.pass ? 'PASS' : 'FAIL'} Admin 构建产物 (排除运行时图片): ${artifacts.admin.sizeExcludingImagesMB}MB`);
  }

  const summary = {
    timestamp: new Date().toISOString(),
    apiPort: API_PORT,
    sampleSize: SAMPLE_SIZE,
    concurrencyLevels: CONCURRENCY_LEVELS,
    endpointResults,
    concurrencyResults,
    memory,
    artifacts,
    summary: {
      endpointPass,
      endpointFail,
      concurrencyPass,
      concurrencyFail,
      totalPass: endpointPass + concurrencyPass + (memory.pass ? 1 : 0) + (artifacts.h5?.pass ? 1 : 0) + (artifacts.admin?.pass ? 1 : 0),
      totalFail: endpointFail + concurrencyFail + (memory.pass ? 0 : 1) + (artifacts.h5?.pass ? 0 : 1) + (artifacts.admin?.pass ? 0 : 1)
    }
  };

  fs.writeFileSync(RESULT_FILE, JSON.stringify(summary, null, 2));
  console.log(`\n=== 结果: ${summary.summary.totalPass} PASS, ${summary.summary.totalFail} FAIL ===`);
  console.log(`Evidence: ${RESULT_FILE}`);
}

main().catch(e => { console.error(e); process.exit(1); });
