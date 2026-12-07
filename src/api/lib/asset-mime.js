/**
 * asset-mime.js — 文件头 magic bytes → 真实 Content-Type（U03 / LOOP-U）。
 * express.static 按扩展名发 Content-Type；本仓库存在「.webp 扩名装 JPEG/PNG/SVG 字节」的历史素材，
 * 浏览器按声明解码失败即破图。static 的 setHeaders 用本函数 sniff 头 12 字节覆盖真型。
 * 只对图片族返回覆盖值（音频/字体保持扩展名原判，避免误覆盖）；判不出返回 null（不覆盖）。
 */
'use strict';

function assetMimeFromMagic(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 4) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf.toString('ascii', 0, 4) === 'GIF8') return 'image/gif';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.length >= 12 && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  const head = buf.toString('utf8', 0, Math.min(buf.length, 200));
  if (head.includes('<svg') || head.startsWith('<?xml')) return 'image/svg+xml';
  return null;
}

module.exports = assetMimeFromMagic;
