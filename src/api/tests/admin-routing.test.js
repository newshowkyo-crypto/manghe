/**
 * LOOP-L L49：后台路由与静态资产一致性（G-84）。
 *   ①注册表↔views 零漂移：96 页逐页核对，custom/dashboard 组件文件必须存在（否则 vite 构建产物缺 chunk）；
 *   ②router 缺页降级：customView 对未注册视图渲染可读占位（西语），模块加载期绝不 throw
 *     「Missing registered admin view」（白屏即事故——收口决策：不得出现该错误）；
 *   ③部署拓扑：nginx /admin/ 深链回壳 + chunk immutable 长缓存 + /admin 301 规范化（与 L07 同源）；
 *   ④vite 构建可产物化（验收命令 npm run build 作为里程碑证据另行实跑）。
 * 读 registry/pages.js（ES module→函数体求值，同 N31 money.js 手法）。
 */
const test = require('node:test').test;
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const { repoPath } = require('./helpers/repo-paths');

const ADMIN_DIR = repoPath('base', 'src', 'admin');

function loadPages() {
  const src = fs.readFileSync(path.join(ADMIN_DIR, 'src/registry/pages.js'), 'utf8');
  const body = src.replace(/export const /g, 'const ').replace(/export default /g, '');
  const sandbox = new Function(body + '\nreturn { PAGES: (typeof PAGES !== "undefined" ? PAGES : []) };');
  return sandbox().PAGES;
}

test('L49 (a) 注册表↔views 零漂移：每个 custom/dashboard 组件文件存在', () => {
  const pages = loadPages();
  assert.ok(pages.length >= 90, '页数：' + pages.length);
  const missing = [];
  for (const p of pages) {
    if ((p.type === 'custom' || p.type === 'dashboard') && p.component && !fs.existsSync(path.join(ADMIN_DIR, 'src/views', p.component + '.vue'))) {
      missing.push(p.path + ' -> ' + p.component);
    }
  }
  assert.deepStrictEqual(missing, [], '缺失组件：' + missing.join('; '));
});

test('L49 (b) router 缺页降级：无模块加载期 throw，缺页渲染中文占位（U32 行为变更：后台语言=中文）', () => {
  const src = fs.readFileSync(path.join(ADMIN_DIR, 'src/router/index.js'), 'utf8');
  assert.ok(!/throw new Error\(`Missing registered admin view/.test(src), '不得于加载期 throw Missing registered admin view');
  assert.ok(src.includes('viewFallback') && src.includes('页面不可用'), '缺页走可读占位（中文）');
  assert.ok(src.includes('catch'), '旧 chunk 加载失败（部署后哈希更替）走降级分支');
  // 占位含排查指引（registry/pages.js + rebuild）
  assert.ok(src.includes('registry/pages.js'), '占位文案指向注册表');
});

test('L49 (c) 未授权深链重定向登录：beforeEach 守卫仍在', () => {
  const src = fs.readFileSync(path.join(ADMIN_DIR, 'src/router/index.js'), 'utf8');
  assert.ok(/beforeEach/.test(src) && /admin_token/.test(src) && /login/.test(src), '无 token 深链 → /login');
});

test('L49 (d) 部署拓扑：nginx /admin/ 深链回壳 + chunk immutable + 无尾斜杠 301', () => {
  const conf = fs.readFileSync(repoPath('base', 'deploy', 'nginx-mx.conf'), 'utf8');
  assert.ok(/location\s*=\s*\/admin\s*\{[^}]*301\s+\/admin\//.test(conf.replace(/\n/g, ' ')), '/admin → 301 /admin/');
  const adminBlock = conf.split('location /admin/')[1] || '';
  assert.ok(adminBlock.includes('/admin/index.html'), 'history 深链回壳');
  assert.ok(adminBlock.includes('immutable'), 'chunk 长缓存 immutable');
});
