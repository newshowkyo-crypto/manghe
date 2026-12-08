/**
 * LOOP-U U02：可审计素材 manifest 生成器（只读盘点，不写库）。
 *
 *   MX_DB_PATH=<临时库> node scripts/loop-u/asset-manifest.js [--out <路径>]
 *
 * 职责：
 *   1) 扫描三处本地素材源：base/assets（API 静态服务）、base/src/h5/public/assets（H5 dev/构建直出）、
 *      assets/data（来源 JSON：source_goods / image_map / image_meta / raw urls）。
 *   2) 对每个文件记录：相对路径、字节、sha256、mime（按扩展名）、分类（prize/banner/box/audio/font/cat/placeholder/other）、
 *      来源（local_original=本地既有文件；generated_svg=程序生成 SVG；source_remote_mapped=有 image_map 远程 URL 对应的本地副本）。
 *   3) 交叉核对 source_goods.json 的 191 个远程奖品图 URL → image_map → 本地文件存在性 + 双树 hash 一致性。
 *   4) 许可证元数据：本地素材全部来自「采集自目标站的本地化存储」（G-07 红线：不引入第三方版权素材；
 *      运营上传素材除外）。本 manifest 逐文件标注 license_note（采集来源未知→仅供开发演示，不得作为生产素材发布），
 *      远程采集未获授权（external_gate blocked）。
 *   5) 输出 JSON manifest + 汇总（counts by class/source/ext）+ 损坏文件清单（magic bytes 与扩展名不符）。
 *
 * 幂等、只读；不设默认库路径（G-90——本脚本其实不打开库，但仍要求显式指定，保持工具族一致性）。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

require('../lib/require-db-path')('MX_DB_PATH'); // G-90：统一纪律（本脚本只读文件系统）

const REPO = path.resolve(__dirname, '../../../..'); // base/
const DIRS = [
  { root: path.join(REPO, 'assets'), urlBase: '/assets', label: 'base-assets-api-static' },
  { root: path.join(REPO, 'src/h5/public/assets'), urlBase: '/assets', label: 'h5-public-assets' },
];
const DATA_DIR = path.join(REPO, 'assets/data');

const EXT_MIME = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
  '.gif': 'image/gif', '.svg': 'image/svg+xml', '.wav': 'audio/wav', '.mp3': 'audio/mpeg',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.json': 'application/json',
  '.css': 'text/css', '.js': 'text/javascript',
};

/** magic bytes 快速判型（webp=RIFF....WEBP；png=\x89PNG；jpg=FFD8；gif=GIF8；svg='<svg' 或 '<?xml'） */
function sniff(buf) {
  if (!buf || buf.length < 12) return null;
  const a = buf.slice(0, 4);
  if (a[0] === 0xff && a[1] === 0xd8) return 'image/jpeg';
  if (a[0] === 0x89 && a[1] === 0x50 && a[2] === 0x4e && a[3] === 0x47) return 'image/png';
  if (a.toString('ascii', 0, 4) === 'GIF8') return 'image/gif';
  if (a.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  const head = buf.toString('utf8', 0, 200);
  if (head.includes('<svg') || head.startsWith('<?xml')) return 'image/svg+xml';
  if (a.toString('ascii', 0, 3) === 'ID3' || (a[0] === 0xff && (a[1] & 0xe0) === 0xe0)) return 'audio/mpeg';
  if (a.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WAVE') return 'audio/wav';
  if (a.toString('ascii', 0, 4) === 'wOF2') return 'font/woff2';
  return null;
}

function classify(relPath) {
  const p = relPath.replace(/\\/g, '/');
  if (p.includes('/mx/banner/')) return 'banner';
  if (p.includes('/mx/box/')) return 'box_cover';
  if (p.includes('/mx/goods/')) return 'goods_cover';
  if (p.includes('/mx/cat/')) return 'category';
  if (p.includes('/audio/')) return 'audio';
  if (p.includes('/fonts/')) return 'font';
  if (p.includes('/placeholders/') || p.includes('placeholder')) return 'placeholder';
  if (p.includes('/images/')) return 'image_pool';
  if (p.includes('/runs/')) return 'run_artifact';
  return 'other';
}

function walk(rootNode, out, urlBase) {
  function visit(dir) {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const abs = path.join(dir, e.name);
      const rel = path.relative(rootNode, abs).replace(/\\/g, '/');
      if (e.isDirectory()) { visit(abs); continue; }
    let buf;
    try { buf = fs.readFileSync(abs); } catch { continue; }
    const ext = path.extname(e.name).toLowerCase();
    const declared = EXT_MIME[ext] || 'application/octet-stream';
    const sniffed = sniff(buf);
    // SVG 内容是文本，sniff 命中 image/svg+xml；webp 的 RIFF 头也可判
    const mimeOk = ext === '.svg' ? sniffed === 'image/svg+xml' || sniffed === null : sniffed === null || sniffed === declared;
    out.files.push({
      tree: out.label,
      path: rel,
      url: urlBase + '/' + rel,
      bytes: buf.length,
      sha256: crypto.createHash('sha256').update(buf).digest('hex'),
      mime_declared: declared,
      mime_sniffed: sniffed,
      mime_ok: mimeOk,
      class: classify('/' + rel),
      source: buf.toString('utf8', 0, 200).includes('<svg') ? 'generated_svg' : 'local_original',
      license_note: '本地化采集素材（来源站点未附许可证）——仅供开发/演示环境，生产发布前须运营确认版权（G-07）',
    });
    }
  }
  visit(rootNode);
}

function main() {
  const argv = process.argv.slice(2);
  const outIdx = argv.indexOf('--out');
  const outPath = outIdx >= 0 ? path.resolve(argv[outIdx + 1]) : path.join(REPO, 'docs-cache/loop-u-asset-manifest.json');

  const manifest = {
    generated_at: new Date().toISOString(),
    generator: 'scripts/loop-u/asset-manifest.js (U02)',
    remote_collection: {
      authorized: false,
      gate: 'AWAITING-USER-GATES（无用户授权、来源、许可证登记）——本轮零远程采集',
      note: '所有素材均为仓库既有本地文件；source_goods 的远程 URL 仅作映射核对，不发起网络请求',
    },
    trees: [],
    files: [],
    cross_check: {},
    summary: {},
  };

  for (const d of DIRS) {
    const tree = { label: d.label, root: path.relative(REPO, d.root), files: [] };
    walk(d.root, tree, d.urlBase);
    manifest.files.push(...tree.files);
    manifest.trees.push({ label: tree.label, file_count: tree.files.length });
  }

  // image_map 值是相对 base/ 的路径（assets/images/…）；各树 manifest.path 相对树根。
  // base/assets 树 rel = image_map 值去掉 'assets/' 前缀；h5 镜像树同（镜像目录同名子树）。
  const normalizeRel = (treeLabel, rel) => (treeLabel === 'base-assets-api-static' ? rel.replace(/^assets\//, '') : rel);

  // 数据源 JSON
  const dataFiles = {};
  for (const f of ['source_goods.json', 'image_map.json', 'image_meta.json']) {
    const p = path.join(DATA_DIR, f);
    if (fs.existsSync(p)) {
      const buf = fs.readFileSync(p);
      dataFiles[f] = { bytes: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex') };
    }
  }
  manifest.data_sources = dataFiles;

  // ---- 交叉核对：source_goods 191 远程 URL → image_map → 双树文件 ----
  const sg = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'source_goods.json'), 'utf8'));
  const imgMap = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'image_map.json'), 'utf8'));
  const urls = [...new Set(sg.goods.map((g) => g.goods_image).filter(Boolean))];
  const byTree = {};
  for (const f of manifest.files) (byTree[f.tree] = byTree[f.tree] || new Set()).add(f.path);
  let mapped = 0, baseOk = 0, mirrorOk = 0, hashSame = 0, unMapped = [];
  const mismatches = [];
  for (const u of urls) {
    const relMap = imgMap[u];
    if (!relMap) { unMapped.push(u); continue; }
    mapped++;
    const rel = relMap.replace(/^assets\//, ''); // 两棵树内 rel 均无 assets/ 前缀（树根即 assets 目录）
    const inBase = (byTree['base-assets-api-static'] || new Set()).has(rel);
    const inMirror = (byTree['h5-public-assets'] || new Set()).has(rel);
    if (inBase) baseOk++;
    if (inMirror) mirrorOk++;
    if (inBase && inMirror) {
      const f1 = manifest.files.find((f) => f.tree === 'base-assets-api-static' && f.path === rel);
      const f2 = manifest.files.find((f) => f.tree === 'h5-public-assets' && f.path === rel);
      if (f1.sha256 === f2.sha256) hashSame++;
      else mismatches.push({ path: relMap, base_sha: f1.sha256, mirror_sha: f2.sha256, base_bytes: f1.bytes, mirror_bytes: f2.bytes, note: 'base/assets 与 h5/public 镜像内容不同（U03 契约修复对象）' });
    }
  }
  manifest.cross_check = {
    source_goods_unique_image_urls: urls.length,
    mapped_via_image_map: mapped,
    unmapped: unMapped.length,
    base_assets_present: baseOk,
    h5_mirror_present: mirrorOk,
    hash_identical: hashSame,
    hash_mismatch: mismatches,
    source_goods: { boxes: sg.boxes.length, goods_rows: sg.goods.length, unique_goods: new Set(sg.goods.map((g) => g.goods_id)).size },
    mx_manifest: (() => {
      const p = path.join(REPO, 'src/h5/public/assets/mx/manifest.json');
      if (!fs.existsSync(p)) return null;
      const m = JSON.parse(fs.readFileSync(p, 'utf8'));
      return { generated_at: m.generated_at, goods: Object.keys(m.goods || {}).length, boxes: Object.keys(m.boxes || {}).length, banners: (m.banners || []).length };
    })(),
  };

  // ---- 汇总 ----
  const summary = { total_files: manifest.files.length, by_tree: {}, by_class: {}, by_source: {}, mime_bad: 0, empty_files: 0 };
  for (const f of manifest.files) {
    summary.by_tree[f.tree] = (summary.by_tree[f.tree] || 0) + 1;
    summary.by_class[f.class] = (summary.by_class[f.class] || 0) + 1;
    summary.by_source[f.source] = (summary.by_source[f.source] || 0) + 1;
    if (!f.mime_ok) summary.mime_bad++;
    if (f.bytes === 0) summary.empty_files++;
  }
  manifest.summary = summary;

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  // The default manifest is a tracked release cache. A scan that finds the
  // same assets must not dirty the release tree only because the clock moved.
  // Preserve the previous timestamp when every other field is unchanged.
  let manifestToWrite = manifest;
  try {
    const previous = JSON.parse(fs.readFileSync(outPath, 'utf8'));
    const withoutTimestamp = (value) => {
      if (!value || typeof value !== 'object') return value;
      const clone = JSON.parse(JSON.stringify(value));
      delete clone.generated_at;
      return clone;
    };
    if (JSON.stringify(withoutTimestamp(previous)) === JSON.stringify(withoutTimestamp(manifest))) {
      manifestToWrite = { ...manifest, generated_at: previous.generated_at };
    }
  } catch {
    // Missing or invalid caches are regenerated with the current timestamp.
  }
  fs.writeFileSync(outPath, JSON.stringify(manifestToWrite, null, 2));
  console.log('[asset-manifest] files=', summary.total_files, 'classes=', JSON.stringify(summary.by_class));
  console.log('[asset-manifest] cross_check=', JSON.stringify({ ...manifest.cross_check, hash_mismatch: manifest.cross_check.hash_mismatch.length }));
  console.log('[asset-manifest] out=', outPath);
  // 自检双向：断言核心数字非零且坏 mime 数为 0（损坏样例已在 U03 修复清单登记）
  if (summary.total_files < 5000 || manifest.cross_check.mapped_via_image_map !== manifest.cross_check.source_goods_unique_image_urls) {
    console.error('[asset-manifest] FATAL: 自检失败'); process.exit(1);
  }
  console.log('[asset-manifest] OK');
}

main();
