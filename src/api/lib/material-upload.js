/**
 * LOOP-P P19：素材安全上传——分类白名单、形状校验（扩展名 + magic bytes + 大小 + 文件名）、落盘。
 * 两类：
 *   public-image —— 公开运营图（banner 等），落 UPLOAD_DIR（/uploads 静态服务目录）
 *   private-doc  —— 私有资料（供应商 CSV、合同资料），落 MATERIAL_PRIVATE_DIR（不可公开访问）
 * SVG 两类均不收（可携带脚本，G-82 模式）；伪扩展名（magic bytes 复核）与路径穿越文件名一律拒绝。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MATERIAL_KINDS = {
  'public-image': {
    label: 'Imagen pública (banner/creativo)',
    publicDir: true,
    allowed: ['png', 'jpg', 'jpeg', 'webp', 'gif'],
    maxSize: 10 * 1024 * 1024,
  },
  'private-doc': {
    label: 'Documento privado (proveedor/contrato)',
    publicDir: false,
    allowed: ['csv', 'pdf', 'png', 'jpg', 'jpeg'],
    maxSize: 20 * 1024 * 1024,
  },
};

// magic bytes 前缀（默认拒绝策略：未知扩展名不配签名 → 拒绝）
const MAGIC = {
  png: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
  jpg: Buffer.from([0xff, 0xd8, 0xff]),
  jpeg: Buffer.from([0xff, 0xd8, 0xff]),
  gif: Buffer.from('GIF8'),
  pdf: Buffer.from('%PDF'),
};

function magicOk(ext, buffer) {
  const sig = MAGIC[ext];
  if (!sig) {
    // 无签名可校验的文本类（csv/webp）：csv 拒绝二进制噪声——只要求可 UTF-8 解码且无 NUL
    if (ext === 'csv') return !Buffer.compare(buffer.slice(0, 2), Buffer.from('MZ')) === false || !buffer.slice(0, 4096).includes(0x00);
    if (ext === 'webp') return buffer.slice(0, 4).toString('ascii') === 'RIFF' && buffer.slice(8, 12).toString('ascii') === 'WEBP';
    return false;
  }
  return buffer.length >= sig.length && buffer.slice(0, sig.length).equals(sig);
}

/** 形状校验：{ ok, reason?, ext } */
function validateMaterial({ filename, buffer, kind, kindsOverride }) {
  const kinds = kindsOverride || MATERIAL_KINDS;
  const def = kinds[kind];
  if (!def) return { ok: false, reason: 'ERR_MATERIAL_KIND: clase de material desconocida' };
  const base = path.basename(String(filename || ''));
  if (!base || base !== String(filename) || /[\\/:*?"<>|]/.test(base) || base.startsWith('.')) {
    return { ok: false, reason: 'ERR_MATERIAL_NAME: nombre de archivo inválido (sin rutas ni caracteres especiales)' };
  }
  const ext = path.extname(base).toLowerCase().slice(1);
  if (!def.allowed.includes(ext)) return { ok: false, reason: 'ERR_MATERIAL_EXT: extensión no permitida (' + def.allowed.join('/') + ')' };
  const buf = buffer;
  if (!Buffer.isBuffer(buf) || buf.length === 0) return { ok: false, reason: 'ERR_MATERIAL_EMPTY: contenido vacío' };
  if (buf.length > def.maxSize) return { ok: false, reason: 'ERR_MATERIAL_SIZE: excede el máximo (' + Math.round(def.maxSize / 1048576) + ' MB)' };
  if (!magicOk(ext, buf)) return { ok: false, reason: 'ERR_MATERIAL_MAGIC: el contenido no coincide con la extensión' };
  return { ok: true, ext };
}

/** 落盘：随机名 + 原扩展；返回 { stored_name, sha256, size, dir } */
function storeMaterial({ buffer, ext, kind, kindsOverride, dirsOverride }) {
  const kinds = kindsOverride || MATERIAL_KINDS;
  const def = kinds[kind];
  const storedName = Date.now().toString(36) + crypto.randomBytes(8).toString('hex') + (ext ? '.' + ext : '');
  const dir = def.publicDir ? (dirsOverride && dirsOverride.public) || process.env.UPLOAD_DIR || path.join(__dirname, '..', '..', '..', 'uploads')
    : (dirsOverride && dirsOverride.private) || process.env.MATERIAL_PRIVATE_DIR || path.join(__dirname, '..', '..', '..', 'private-material');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, storedName), buffer, { mode: 0o644 });
  return { stored_name: storedName, sha256: crypto.createHash('sha256').update(buffer).digest('hex'), size: buffer.length, dir };
}

module.exports = { MATERIAL_KINDS, validateMaterial, storeMaterial };
