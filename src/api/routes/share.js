// LOOP-K N39（G-75/G-92）：盒子分享页——不含 hash 的可抓取地址，返回带分享标签的最小页面 + meta refresh 跳转。
// 无鉴权、只读、不碰资金；404 口径同 fair.js（盒子不存在或 status ≠ 1）。
const express = require('express');
const { getDB } = require('../lib/db');

const router = express.Router();

// 分享页缺省描述（盒子 desc_text 为空时用；与 H5 首页 description 相同）
const DEFAULT_DESC = 'Caja misteriosa con premios reales · probabilidades transparentes · retiro vía SPEI';

/** HTML 转义：& < > " '（写进属性值与文本的动态值一律先过这里） */
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** 站点对外地址：优先 PUBLIC_BASE_URL（去尾斜杠，G-92 全站唯一配置）；缺省回落 proto + Host */
function siteOrigin(req) {
  const configured = process.env.PUBLIC_BASE_URL;
  if (configured && String(configured).trim()) return String(configured).trim().replace(/\/+$/, '');
  const proto = (req.headers && req.headers['x-forwarded-proto']) || req.protocol || 'http';
  const host = (req.headers && req.headers.host) || '';
  return `${String(proto).split(',')[0].trim()}://${host}`;
}

router.get('/box/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(404).json({ code: 404, msg: 'Not Found' });
  let box = null;
  try {
    box = getDB().prepare('SELECT id, name, desc_text, status FROM blind_box WHERE id = ?').get(id);
  } catch (e) { box = null; }
  if (!box || box.status !== 1) return res.status(404).json({ code: 404, msg: 'Not Found' });

  const origin = siteOrigin(req);
  const title = box.name || 'Caja Misteriosa MX';
  const desc = (box.desc_text && String(box.desc_text).trim()) || DEFAULT_DESC;
  const image = `${origin}/share/box-1200x630.png`;
  const html = `<!doctype html>
<html lang="es-MX">
<head>
<meta charset="UTF-8">
<title>${esc(title)}</title>
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(image)}">
<meta name="twitter:card" content="summary_large_image">
<meta http-equiv="refresh" content="0; url=/${esc(`#/box/${id}`)}">
</head>
<body>
<h1>${esc(title)}</h1>
<p>${esc(desc)}</p>
<p><a href="/${esc(`#/box/${id}`)}" rel="noopener">Ver caja</a></p>
</body>
</html>`;
  // 盒子下架后分享页不应被缓存（CSP 禁内联脚本 → 用 meta refresh 跳转）
  res.set('Cache-Control', 'no-store');
  res.type('text/html').send(html);
});

module.exports = router;
