/**
 * 原版 H5 upload 路由
 * R6-P2-03: 实现上传功能，带权限控制和文件验证
 */
const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { getDB } = require('../lib/db');

const router = express.Router();

// 上传配置（N49 / G-82：限制常量对外导出，供测试断言；四个入口 /admin|api/upload × image|upload 共用）
const UPLOAD_CONFIG = {
  maxFileSize: 5 * 1024 * 1024, // 5MB
  allowedTypes: ['jpg', 'jpeg', 'png', 'webp', 'gif'], // SVG 不放开（可携带脚本）
  uploadDir: process.env.UPLOAD_DIR || path.join(__dirname, '../../../uploads'),
};
module.exports.UPLOAD_CONFIG = UPLOAD_CONFIG; // 提前挂载（文件尾的 module.exports = router 会覆盖整对象）

// 确保上传目录存在
if (!fs.existsSync(UPLOAD_CONFIG.uploadDir)) {
  fs.mkdirSync(UPLOAD_CONFIG.uploadDir, { recursive: true });
}

// 配置 multer
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOAD_CONFIG.uploadDir);
  },
  filename: (req, file, cb) => {
    // 生成安全的文件名：时间戳 + 随机字符串 + 原扩展名
    const timestamp = Date.now();
    const randomStr = crypto.randomBytes(8).toString('hex');
    const ext = path.extname(file.originalname).toLowerCase();
    const safeFilename = `${timestamp}_${randomStr}${ext}`;
    cb(null, safeFilename);
  },
});

const fileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase().slice(1);
  if (UPLOAD_CONFIG.allowedTypes.includes(ext)) {
    cb(null, true);
  } else {
    cb(new Error(`Tipo de archivo no admitido: ${ext}. Tipos permitidos: ${UPLOAD_CONFIG.allowedTypes.join(', ')}`), false);
  }
};

const upload = multer({
  storage,
  limits: {
    fileSize: UPLOAD_CONFIG.maxFileSize,
  },
  fileFilter,
});

// 验证文件类型（通过 magic number）
async function validateFileType(filePath) {
  const buffer = fs.readFileSync(filePath, { flag: 'r' });
  const signatures = {
    'image/jpeg': [buffer[0] === 0xFF && buffer[1] === 0xD8],
    'image/png': [buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4E && buffer[3] === 0x47],
    'image/gif': [buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46],
    'image/webp': [buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46],
  };

  for (const [type, checks] of Object.entries(signatures)) {
    if (checks.every(c => c)) {
      try {
        const image=require('sharp')(filePath,{limitInputPixels:16000000});
        const meta=await image.metadata();
        const expected={'image/jpeg':'jpeg','image/png':'png','image/gif':'gif','image/webp':'webp'}[type];
        const ext=path.extname(filePath).slice(1);
        if(meta.format!==expected || !([expected,expected==='jpeg'?'jpg':expected].includes(ext)))return null;
        await image.stats();
        return type;
      }catch{return null;}
    }
  }
  return null;
}

// 记录上传文件到数据库
function recordUpload(req, detectedType, uploadType) {
  const db = getDB();
  const result = db.prepare(`
    INSERT INTO upload_file (filename, filepath, size, mime, uploader_id, upload_type, created_at)
    VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
  `).run(req.file.filename, req.file.path, req.file.size, detectedType, req.user?.id || req.admin?.id || null, req.admin?'admin-'+uploadType:uploadType);
  return result.lastInsertRowid;
}

// ==================== 上传图片 ====================
router.post('/image', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.json({ code: 400, msg: 'No se subió ningún archivo.', data: null });
    }

    // 验证文件类型
    const detectedType = await validateFileType(req.file.path);
    if (!detectedType) {
      // 删除无效文件
      fs.unlinkSync(req.file.path);
      return res.json({ code: 400, msg: 'Tipo de archivo no válido.', data: null });
    }

    // 记录上传文件到数据库
    const id = recordUpload(req, detectedType, 'image');

    res.json({
      code: 200,
      msg: 'Subida exitosa.',
      data: {
        id,
        filename: req.file.filename,
        url: `/uploads/${req.file.filename}`,
        size: req.file.size,
        mime_type: detectedType,
      },
    });
  } catch (e) {
    // 清理上传的文件
    if (req.file && req.file.path && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    console.error('[upload/image]', e.message);
    res.json({ code: 500, msg: 'Error al subir.', data: null });
  }
});

// ==================== 上传文件 ====================
router.post('/upload', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.json({ code: 400, msg: 'No se subió ningún archivo.', data: null });
    }

    // 验证文件类型
    const detectedType = await validateFileType(req.file.path);
    if (!detectedType) {
      fs.unlinkSync(req.file.path);
      return res.json({ code: 400, msg: 'Tipo de archivo no válido.', data: null });
    }

    // 记录上传文件到数据库
    const id = recordUpload(req, detectedType, 'file');

    res.json({
      code: 200,
      msg: 'Subida exitosa.',
      data: {
        id,
        filename: req.file.filename,
        url: `/uploads/${req.file.filename}`,
        size: req.file.size,
        mime_type: detectedType,
      },
    });
  } catch (e) {
    if (req.file && req.file.path && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    console.error('[upload/upload]', e.message);
    res.json({ code: 500, msg: 'Error al subir.', data: null });
  }
});

// ==================== 错误处理 ====================
router.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.json({ code: 400, msg: `El archivo supera el límite de tamaño (máx. ${UPLOAD_CONFIG.maxFileSize / 1024 / 1024} MB)`, data: null });
    }
    return res.json(require('../lib/security').errorBody(err, 400));
  }
  console.error('[upload error]', err.message);
  // N49（G-82）：类型不符（fileFilter 抛的普通 Error）按 400 返回；该路径 multer 未落盘，无残留
  res.json({ code: 400, msg: 'Tipo de archivo no admitido.', data: null });
});

module.exports = router;
module.exports.UPLOAD_CONFIG = UPLOAD_CONFIG; // N49：文件尾再挂一次，保证导出存活
