/**
 * loop-u-security.test.js — U37/U38/U39（LOOP-U）：素材与目录安全契约测试（G-83 双向自测）。
 *
 * U37 上传安全断言（复验既有守卫常量）：
 *   - UPLOAD_CONFIG：5MB 上限、白名单 jpg/jpeg/png/webp/gif、SVG 不放开。
 *   - lib/asset-mime magic sniff：jpeg/png/gif/webp/svg 正判；文本/空 buffer → null。
 * U38 引用完整性：
 *   - asset-mime 对 magic 与扩展名不符时返回真型（中间件据此覆盖 Content-Type）。
 *   - admin-assets blockers：与上架守卫同口径（fair.validateBoxEV / sourcesForGoods 引用存在）。
 * U39 契约与审计：
 *   - /admin/goods/msrp 守卫（模块级纯逻辑复验）：负估值/非法来源拒绝；nominal 归一小写。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { test } = require('node:test');
const assert = require('node:assert');

const { UPLOAD_CONFIG } = require('../routes/upload');
const assetMime = require('../lib/asset-mime');
const msrp = require('../lib/msrp-source');

test('U37 upload config: 5MB + no SVG', () => {
  assert.equal(UPLOAD_CONFIG.maxFileSize, 5 * 1024 * 1024);
  for (const ext of ['jpg', 'jpeg', 'png', 'webp', 'gif']) assert.ok(UPLOAD_CONFIG.allowedTypes.includes(ext), ext);
  assert.ok(!UPLOAD_CONFIG.allowedTypes.includes('svg'), 'svg not allowed');
});

test('U37/U38 asset-mime magic sniffing', () => {
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(8)]);
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(8)]);
  const gif = Buffer.from('GIF89a' + '0'.repeat(6), 'ascii');
  const webp = Buffer.from('RIFF0000WEBPVP8 ', 'ascii');
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>', 'utf8');
  const txt = Buffer.from('hello world this is not an image at all', 'utf8');
  assert.equal(assetMime(png), 'image/png');
  assert.equal(assetMime(jpg), 'image/jpeg');
  assert.equal(assetMime(gif), 'image/gif');
  assert.equal(assetMime(webp), 'image/webp');
  assert.equal(assetMime(svg), 'image/svg+xml');
  assert.equal(assetMime(txt), null, 'plain text not detected as image');
  assert.equal(assetMime(Buffer.alloc(0)), null);
});

test('U38 msrp-source: nominal normalization and invalid forms', () => {
  assert.equal(msrp.normalizeMsrpSource('NOMINAL'), 'nominal');
  assert.equal(msrp.normalizeMsrpSource('  https://tienda.mx/item '), 'https://tienda.mx/item');
  assert.equal(msrp.normalizeMsrpSource('javascript:alert(1)'), null, 'js scheme rejected');
  assert.equal(msrp.normalizeMsrpSource('http://'), null, 'no host rejected');
  assert.equal(msrp.normalizeMsrpSource('<script>x</script>'), null);
  assert.equal(msrp.normalizeMsrpSource('https://x.mx/' + 'a'.repeat(600)), null, 'over 500 chars rejected');
});

test('U39 catalog blockers modules resolve (contract wiring)', () => {
  const fair = require('../services/fair');
  const evr = fair.validateBoxEV({ price: 1000, items: [{ odds_bps: 10000, value: 2000 }] });
  assert.equal(evr.ok, true, 'EV 2000/10000 price passes (≥price)');
  const evr2 = fair.validateBoxEV({ price: 1000, items: [{ odds_bps: 10000, value: 500 }] });
  assert.equal(evr2.ok, false, 'EV below price rejected');
  const rc = fair.validateRecycleEV({ price: 1000, items: [{ odds_bps: 10000, value_cents: 1000, cashout_rate_bps: 8200 }] });
  assert.equal(rc.ok, true, 'recycle EV 0.82≤0.95 cap passes');
});
