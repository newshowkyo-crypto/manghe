// LOOP-L L08：容器完整构建产物——静态可验证测试（无 Docker 环境的部分列 external gate）。
// 卡面：(1) 镜像含 H5 与 Admin 正式产物、启动命令、健康检查、非 root；
// (2) mock：缺少 dist、只读 uploads、非 root 写目录（Dockerfile 结构断言 + 本机目录形态验证）；
// (3) 系统：docker build/run/healthcheck/优雅停止 → 需要 Docker（external gate，L76 矩阵补跑）。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const BASE = path.resolve(__dirname, '..', '..', '..');
const DOCKERFILE = path.join(BASE, 'Dockerfile');

test('L08 (a) Dockerfile 结构：多阶段、非 root、HEALTHCHECK、SIGTERM、MX_DB_PATH 无默认值之外硬编码', () => {
  const d = fs.readFileSync(DOCKERFILE, 'utf8');
  assert.ok(/FROM node:22-alpine AS builder/.test(d), '多阶段构建');
  assert.ok(/USER node/.test(d), '非 root 运行');
  assert.ok(/HEALTHCHECK[^\n]*--interval/.test(d), 'HEALTHCHECK 定义');
  assert.ok(/STOPSIGNAL SIGTERM/.test(d), 'SIGTERM 优雅停机信号');
  assert.ok(/ENV MX_DB_PATH=\/app\/data\/blindbox-mx\.db/.test(d), 'MX_DB_PATH 显式指向挂卷路径（运行编排可覆盖）');
  assert.ok(!/database\/blindbox-mx\.db/.test(d) && !/COPY.*database/.test(d), '不拷贝受保护库目录');
  assert.ok(/CMD \["node", "src\/api\/index\.js"\]/.test(d), 'PID 1 = node（npm 不拦截信号）');
  // H5 与 Admin 产物都进镜像
  assert.ok(/COPY --from=builder .+h5\/src\/dist/.test(d), 'H5 dist 进镜像');
  assert.ok(/COPY --from=builder .+admin\/src\/dist/.test(d), 'Admin dist 进镜像');
  // 构建在 builder 阶段跑双端 build
  assert.ok(/npm run build --prefix \.\/h5/.test(d) && /npm run build --prefix \.\/admin/.test(d), 'builder 阶段跑双端构建');
});

test('L08 (b) 本机产物形态：双端 dist 齐且 index.html 存在（镜像构建的输入前提）', () => {
  for (const p of ['src/h5/dist/index.html', 'src/admin/dist/index.html']) {
    assert.ok(fs.existsSync(path.join(BASE, p)), p + ' 存在（先 npm run build）');
  }
  // H5 dist 有 assets chunk；Admin dist 有 assets chunk
  for (const p of ['src/h5/dist/assets', 'src/admin/dist/assets']) {
    const dir = path.join(BASE, p);
    assert.ok(fs.existsSync(dir) && fs.readdirSync(dir).some((f) => f.endsWith('.js')), p + ' 含 chunk');
  }
});

test('L08 (c) mock：非 root 写目录——uploads/data 可由普通用户创建；受保护库目录不在镜像内', () => {
  const d = fs.readFileSync(DOCKERFILE, 'utf8');
  assert.ok(/mkdir -p \/app\/uploads \/app\/data/.test(d), '可写目录显式创建（USER node 后）');
  const userIdx = d.indexOf('USER node');
  const mkdirIdx = d.indexOf('mkdir -p /app/uploads /app/data');
  assert.ok(userIdx !== -1 && mkdirIdx > userIdx, '可写目录创建在 USER node 之后（node 用户有权限）');
  // 镜像不COPY 仓库 database/（protected）
  assert.ok(!/^COPY\s+.*database/m.test(d), '无 database 目录 COPY');
  // 缺 dist 场景：builder 阶段自己跑 build 产出 dist——不依赖宿主机 dist 存在（修复旧 Dockerfile 直接 COPY src/h5/dist 的脆弱点）
  assert.ok(!/COPY src\/h5\/dist/.test(d), '不再 COPY 宿主机 dist（旧脆弱写法）');
});

test('L08 (d) 优雅停机入口：index.js 处理 SIGTERM/SIGINT（server.close 语义在 L10 卡行为级验证）', () => {
  const idx = fs.readFileSync(path.join(BASE, 'src', 'api', 'index.js'), 'utf8');
  assert.ok(/SIGTERM|SIGINT/.test(idx), 'index.js 有信号处理（L10 完善前的现状核对）');
});
