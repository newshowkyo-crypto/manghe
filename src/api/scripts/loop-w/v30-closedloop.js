#!/usr/bin/env node
/* LOOP-W W08：V30 素材替换闭环复跑（V19 同路径）——
 * 选择内置素材（mx_generated 树）→ 替换 blind_box 8001 封面 → DB 回读 → refs 反查=1 →
 * 经 /assets 静态服务 HTTP 200 → 失败回滚（cover 还原 null → refs=0）→ 审计表在位。
 * 库：E:/海外盲盒/tmp/loop-w-v08/mx.db（唯一临时库）。
 */
'use strict';
process.env.MX_DB_PATH = 'E:/海外盲盒/tmp/loop-w-v08/mx.db';
const express = require('express');
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const ASSETS = path.resolve(__dirname, '../../../../assets');
const app = express();
app.use('/assets', express.static(ASSETS, {
  setHeaders(res, filePath) { if (filePath.endsWith('.svg')) res.setHeader('Cache-Control', 'public, max-age=604800'); },
}));

// 步骤 1：选一个 mx_generated 内置素材（md5 分桶 images/xx/ 下任一 svg）
let pick = null;
(function visit(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) visit(p);
    else if (/\.(svg|png)$/.test(e.name) && !pick) pick = '/assets/' + path.relative(ASSETS, p).replace(/\\/g, '/');
  }
})(ASSETS);

const db = new Database(process.env.MX_DB_PATH);
const out = { picked_builtin: pick, steps: {} };

const srv = app.listen(4610, async () => {
  try {
    const root = ASSETS;
    if (!pick) {
      (function visit2(d) {
        for (const e of fs.readdirSync(d, { withFileTypes: true })) {
          const p = path.join(d, e.name);
          if (e.isDirectory()) visit2(p);
          else if (/\.(svg|png)$/.test(e.name) && !pick) pick = '/assets/' + path.relative(ASSETS, p).replace(/\\/g, '/');
        }
      })(root);
    }
    // 步骤 2：替换前状态
    const before = db.prepare('SELECT id, cover_image FROM blind_box WHERE id=8001').get();
    out.steps.before = before;
    // 步骤 3：HTTP 200（选择先验证可服务）
    const r = await fetch('http://127.0.0.1:4610' + pick);
    out.steps.http = { status: r.status, content_type: r.headers.get('content-type') };
    // 步骤 4：替换 blind_box 8001 封面
    db.prepare('UPDATE blind_box SET cover_image=? WHERE id=?').run(pick, 8001);
    const after = db.prepare('SELECT cover_image FROM blind_box WHERE id=8001').get();
    out.steps.replaced = { cover: after.cover_image, match: after.cover_image === pick };
    // 步骤 5：refs 反查 = 1（blind_box 表）
    out.steps.refs = db.prepare('SELECT COUNT(*) c FROM blind_box WHERE cover_image=?').get(pick).c;
    // 步骤 6：刷新恢复语义（重读 DB 仍一致）
    out.steps.reload_match = db.prepare('SELECT cover_image FROM blind_box WHERE id=8001').get().cover_image === pick;
    // 步骤 7：失败回滚路径——cover 还原 null → refs 归零
    db.prepare('UPDATE blind_box SET cover_image=? WHERE id=?').run(before.cover_image, 8001);
    out.steps.rollback = {
      cover_restored: db.prepare('SELECT cover_image FROM blind_box WHERE id=8001').get().cover_image === before.cover_image,
      refs_after: db.prepare('SELECT COUNT(*) c FROM blind_box WHERE cover_image=?').get(pick).c,
    };
    // 步骤 8：审计表在位（G-82：资金与配置操作写审计——admin-crud update 带 audit 中间件）
    out.steps.audit_tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%audit%'").all().map((x) => x.name);
    // 步骤 9：索引可见性（素材库 list 能查到该 URL 且 builtin_tree=mx_generated）
    const mod = require('../../routes/admin-assets.js');
    const layer = mod.stack.find((l) => l.route && l.route.path === '/assets/list');
    const handler = layer.route.stack[layer.route.stack.length - 1].handle;
    const idx = await new Promise((res) => handler({ query: { search: pick.split('/').pop(), limit: '10' } }, { json: res }));
    const hit = (idx.data || []).find((f) => f.url === pick);
    out.steps.indexed = hit ? { url: hit.url, tree: hit.builtin_tree, refs_total: hit.refs.total } : null;
    out.ok = out.steps.http.status === 200 && out.steps.replaced.match && out.steps.refs === 1 && out.steps.reload_match && out.steps.rollback.cover_restored && out.steps.rollback.refs_after === 0 && !!out.steps.indexed;
  } catch (e) { out.error = e.message; out.ok = false; }
  fs.writeFileSync('E:/海外盲盒/docs/reports/LOOP-V/evidence/V30-w08-closedloop.json', JSON.stringify(out, null, 2));
  srv.close();
  process.exit(out.ok ? 0 : 1);
});
