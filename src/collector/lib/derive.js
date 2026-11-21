/**
 * 派生模块：真实 WebP 转码和多尺寸生成
 * R3-P1-06：使用 sharp 实现真实转码
 * R6-P1-03：添加原图webp转换和发布功能
 */
import sharp from 'sharp';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';

/**
 * 将图片转换为webp格式并以内容hash命名
 * @param {string} srcPath - 原图路径
 * @param {string} destDir - 输出目录（assets/images）
 * @param {object} options - 配置
 * @returns {object} 转换结果 {path, hash, status}
 */
export async function convertToWebp(srcPath, destDir, options = {}) {
  const quality = options.quality || 85;
  
  try {
    // 先转换为webp到临时文件
    const tempPath = path.join(destDir, `.temp-${Date.now()}-${Math.random().toString(36).substring(2)}.webp`);
    
    await sharp(srcPath)
      .toFormat('webp', { quality })
      .toFile(tempPath);
    
    // 计算内容hash
    const content = fs.readFileSync(tempPath);
    const hash = crypto.createHash('sha256').update(content).digest('hex');
    
    // 按hash前2位分目录
    const subdir = hash.substring(0, 2);
    const finalDir = path.join(destDir, subdir);
    if (!fs.existsSync(finalDir)) {
      fs.mkdirSync(finalDir, { recursive: true });
    }
    
    const finalPath = path.join(finalDir, `${hash}.webp`);
    
    // 如果目标已存在，检查hash是否一致
    if (fs.existsSync(finalPath)) {
      const existingHash = crypto.createHash('sha256').update(fs.readFileSync(finalPath)).digest('hex');
      if (existingHash === hash) {
        fs.unlinkSync(tempPath);
        return { path: finalPath, hash, status: 'existing' };
      }
      // hash不一致，不覆盖
      fs.unlinkSync(tempPath);
      return { path: finalPath, hash, status: 'conflict', existingHash };
    }
    
    // 移动临时文件到最终位置
    fs.renameSync(tempPath, finalPath);
    
    return { path: finalPath, hash, status: 'published' };
  } catch (e) {
    return { path: null, hash: null, status: 'error', error: e.message };
  }
}

/**
 * 生成派生图
 * @param {string} srcPath - 原图路径
 * @param {string} destDir - 输出目录
 * @param {object} options - 配置
 * @returns {Array} 派生文件列表
 */
export async function generateDerivatives(srcPath, destDir, options = {}) {
  const widths = options.widths || [200, 400, 800];
  const format = options.format || 'webp';
  const quality = options.quality || 85;

  const derivatives = [];
  const basename = path.basename(srcPath, path.extname(srcPath));

  // 读取原图元数据
  const metadata = await sharp(srcPath).metadata();
  const originalWidth = metadata.width;

  for (const width of widths) {
    // 不无意义放大
    if (width > originalWidth) continue;

    const destPath = path.join(destDir, `${basename}-${width}w.${format}`);

    try {
      await sharp(srcPath)
        .resize(width, null, { withoutEnlargement: true })
        .toFormat(format, { quality })
        .toFile(destPath);

      const stats = fs.statSync(destPath);
      derivatives.push({
        width,
        format,
        path: destPath,
        size: stats.size,
      });
    } catch (e) {
      // 如果该尺寸生成失败，继续下一个
      console.warn(`⚠️ Failed to generate ${width}w derivative: ${e.message}`);
    }
  }

  return derivatives;
}

/**
 * 验证图片完整性
 * @param {string} filePath - 图片路径
 * @returns {object} 验证结果
 */
export async function validateImage(filePath) {
  try {
    const metadata = await sharp(filePath).metadata();
    return {
      valid: true,
      format: metadata.format,
      width: metadata.width,
      height: metadata.height,
      size: fs.statSync(filePath).size,
    };
  } catch (e) {
    return {
      valid: false,
      error: e.message,
    };
  }
}

/**
 * 安全栅格化 SVG
 * @param {string} srcPath - SVG 路径
 * @param {string} destPath - 输出路径
 * @param {number} width - 宽度
 */
export async function rasterizeSvg(srcPath, destPath, width = 800) {
  try {
    await sharp(srcPath, { density: 300 })
      .resize(width)
      .png()
      .toFile(destPath);
    return { success: true, path: destPath };
  } catch (e) {
    return { success: false, error: e.message };
  }
}
