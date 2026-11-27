/**
 * LOOP-L L04：测试路径去绝对化——共享 helper。
 * 这些测试需要从 h5 的依赖树解析模块（@vue/compiler-sfc、vue 等；api 的 node_modules 没有它们），
 * 或要拿仓库内的固定路径（h5 源码、docs 工具、夹具库）。旧写法把 E:/海外盲盒 写死——
 * 清洁检出或 Linux 上不可用。这里统一用 __dirname 相对推导 + 环境变量覆盖（HAICANG_REPO），
 * 语义与原值一致：同一仓库内解析，不依赖检出位置。
 */
const path = require('path');
const fs = require('fs');

// __dirname = base/src/api/tests/helpers → 上两级是 src；再上一级才是 base/src/api。
// 用绝对推导链：helpers → tests → api。
const API_DIR = path.resolve(__dirname, '..', '..');           // tests/helpers → api → src（helpers 的上两级 = src/api）
if (!fs.existsSync(path.join(API_DIR, 'package.json'))) {
  // 防御：目录布局变化时立即暴露，而不是解析到错的位置静默失败
  throw new Error('repo-paths: API_DIR 推导错误（' + API_DIR + '）——helpers 目录移动过？');
}
const BASE_DIR = path.resolve(API_DIR, '..');                  // base
const REPO_DIR = path.resolve(BASE_DIR, '..', '..');           // base → 仓库根（base 的上一级；base/ 与 docs/ 都在它下面）
if (!fs.existsSync(path.join(REPO_DIR, 'base', 'database', 'schema.sql'))) {
  throw new Error('repo-paths: REPO_DIR 推导错误（' + REPO_DIR + '）——找不到 base/database/schema.sql');
}

const REPO = process.env.HAICANG_REPO
  ? path.resolve(process.env.HAICANG_REPO)
  : REPO_DIR;

/** 从 h5 的依赖树解析并 require 模块（vue 编译器等取自 h5/node_modules） */
function loadFromH5(moduleName) {
  const h5Dir = path.join(REPO, 'base', 'src', 'h5');
  const resolved = require.resolve(moduleName, { paths: [h5Dir, path.join(h5Dir, 'node_modules')] });
  return require(resolved);
}

/** 从 api 的依赖树解析并 require 模块（jsonwebtoken 等） */
function loadFromApi(moduleName) {
  return require(require.resolve(moduleName, { paths: [API_DIR] }));
}

/** 仓库内路径（base/…、docs/…） */
function repoPath(...segs) {
  return path.join(REPO, ...segs);
}

/**
 * e2e 夹具库路径：优先显式环境变量 LOOP_L_FIXTURE_DB；
 * 否则用仓库 database/loopj-e2e.db（存在时）；都没有 → null（调用方决定跳过或换自建夹具）。
 */
function fixtureDbPath() {
  if (process.env.LOOP_L_FIXTURE_DB) return process.env.LOOP_L_FIXTURE_DB;
  const p = repoPath('base', 'database', 'loopj-e2e.db');
  return fs.existsSync(p) ? p : null;
}

/** db-tripwire 预加载脚本路径（存在才返回；LOOP-K 工具随仓库走） */
function tripwirePath() {
  const p = repoPath('docs', 'LOOP-K', 'review-tools', 'db-tripwire.cjs');
  return fs.existsSync(p) ? p : null;
}

module.exports = { REPO, BASE_DIR, API_DIR, loadFromH5, loadFromApi, repoPath, fixtureDbPath, tripwirePath };
