/**
 * fix-asset-extensions.js — U03（LOOP-U）：素材真型与扩展名一致性修复（幂等）。
 *
 * 问题：历史素材/程序生成兜底存在「内容真型 ≠ .webp 扩展名」的文件（SVG/JPEG/PNG 字节装进 .webp 名）。
 *   express 与 vite 都按扩展名发 Content-Type，浏览器解码失败 → 前台破图。
 * 修复动作（幂等，重复执行零改动）：
 *   1) 扫描两棵素材树（base/assets 与 base/src/h5/public/assets），对「sniff 真型 ≠ 扩展名声明」的
 *      图片文件改名为真扩展名（同目录，冲突时加序号）。
 *   2) 同步引用源：assets/data/image_map.json 的本地路径、src/h5/public/assets/mx/manifest.json 的
 *      goods url（改扩展后的新名）。数据库列（goods.cover_image 等）由 U04 导入器以 manifest 为准写入，
 *      本脚本不碰库。
 *   3) images/assets/** 嵌套目录（前轮误复制的重复垃圾，两树共 458 个）登记到报告，不删除（U47 清理）。
 *
 *   MX_DB_PATH=<任意显式路径> node scripts/loop-u/fix-asset-extensions.js [--dry-run]
 */
'use strict';
const fs = require('fs');
const path = require('path');
require('../lib/require-db-path')('MX_DB_PATH'); // G-90：工具族纪律（本脚本只动文件系统）

const REPO = path.resolve(__dirname, '../../../..');
const TREES = [path.join(REPO, 'assets'), path.join(REPO, 'src/h5/public/assets')];
const IMG_MAP_PATH = path.join(REPO, 'assets/data/image_map.json');
const MX_MANIFEST_PATH = path.join(REPO, 'src/h5/public/assets/mx/manifest.json');

const EXT_BY_MIME = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/gif': '.gif', 'image/webp': '.webp', 'image/svg+xml': '.svg' };
const MIME_BY_EXT = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml' };

function sniff(buf) {
  if (!buf || buf.length < 4) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf.toString('ascii', 0, 4) === 'GIF8') return 'image/gif';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.length >= 12 && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  const head = buf.toString('utf8', 0, Math.min(buf.length, 200));
  if (head.includes('<svg') || head.startsWith('<?xml')) return 'image/svg+xml';
  return null;
}

function walk(root) {
  const out = [];
  const visit = (dir) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) { visit(abs); continue; }
      out.push(abs);
    }
  };
  visit(root);
  return out;
}

function main() {
  const dry = process.argv.includes('--dry-run');
  const report = { dry_run: dry, renamed: [], skipped_ok: 0, nested_junk: { files: 0, trees: [] }, image_map_updated: 0, mx_manifest_updated: 0, conflicts: [] };
  const renames = []; // { fromAbs, toAbs, relFrom, relTo }

  for (const root of TREES) {
    const rel = path.relative(REPO, root).replace(/\\/g, '/');
    for (const abs of walk(root)) {
      const relPath = path.relative(root, abs).replace(/\\/g, '/');
      if (relPath.startsWith('images/assets/')) { report.nested_junk.files++; continue; } // 垃圾登记不处理
      const ext = path.extname(abs).toLowerCase();
      if (!MIME_BY_EXT[ext]) continue; // 非图片族不动
      let buf;
      try { buf = fs.readFileSync(abs); } catch { continue; }
      const real = sniff(buf);
      if (!real || real === MIME_BY_EXT[ext]) { report.skipped_ok++; continue; }
      const newExt = EXT_BY_MIME[real];
      let target = abs.slice(0, -ext.length) + newExt;
      let n = 1;
      while (fs.existsSync(target) && target !== abs) {
        report.conflicts.push(path.relative(REPO, target).replace(/\\/g, '/'));
        target = abs.slice(0, -ext.length) + '.' + n + newExt;
        n++;
      }
      if (target === abs) continue;
      renames.push({ fromAbs: abs, toAbs: target, relFrom: rel + '/' + relPath, relTo: rel + '/' + path.relative(root, target).replace(/\\/g, '/') });
    }
  }

  // 执行改名（内容 hash 不变；只是名字对齐真型）
  for (const r of renames) {
    report.renamed.push({ from: r.relFrom, to: r.relTo });
    if (!dry) fs.renameSync(r.fromAbs, r.toAbs);
  }

  // 同步 image_map.json（值形如 assets/images/xx/xx.webp → base 树内新名）
  if (!dry && renames.length) {
    const map = JSON.parse(fs.readFileSync(IMG_MAP_PATH, 'utf8'));
    const byFrom = new Map(renames.map((r) => [r.relFrom, r.relTo]));
    for (const [u, rel] of Object.entries(map)) {
      const nt = byFrom.get(rel);
      if (nt) { map[u] = nt; report.image_map_updated++; }
    }
    fs.writeFileSync(IMG_MAP_PATH, JSON.stringify(map, null, 2));
  }

  // 同步 mx/manifest.json（goods url /assets/mx/goods/<id>.<ext>；boxes/banners 生成物 .svg 已对齐）
  if (!dry && renames.length) {
    const mf = JSON.parse(fs.readFileSync(MX_MANIFEST_PATH, 'utf8'));
    for (const [id, v] of Object.entries(mf.goods || {})) {
      const url = v && v.url;
      if (typeof url !== 'string') continue;
      const relNow = 'src/h5/public' + url;
      const hit = renames.find((r) => r.relFrom === relNow);
      if (hit) { v.url = '/assets/mx/' + path.basename(hit.relTo); mf.goods[id].url = v.url; report.mx_manifest_updated++; }
    }
    fs.writeFileSync(MX_MANIFEST_PATH, JSON.stringify(mf, null, 2));
  }

  console.log('[fix-asset-ext] dry_run=', dry, 'renamed=', report.renamed.length, 'ok=', report.skipped_ok, 'nested_junk=', report.nested_junk.files, 'imgmap_upd=', report.image_map_updated, 'mxmf_upd=', report.mx_manifest_updated, 'conflicts=', report.conflicts.length);
  const out = path.join(REPO, 'src/api/scripts/loop-u/fix-asset-ext-report.json');
  fs.writeFileSync(out, JSON.stringify(report, null, 2));
  console.log('[fix-asset-ext] report →', out);
}

main();
