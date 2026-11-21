/**
 * 安全 HTTP 下载模块
 * R3-P1-06：增加 Content-Type 交叉验证
 * - 主机白名单
 * - 超时控制
 * - 最大文件大小
 * - 重试与退避
 * - 魔数校验
 * - Content-Type 与真实格式交叉验证
 */
import http from 'http';
import https from 'https';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

// 文件魔数签名
const MAGIC_SIGNATURES = {
  'image/jpeg': [[0xFF, 0xD8, 0xFF]],
  'image/png': [[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]],
  'image/gif': [[0x47, 0x49, 0x46, 0x38, 0x37, 0x61], [0x47, 0x49, 0x46, 0x38, 0x39, 0x61]],
  'image/webp': [[0x52, 0x49, 0x46, 0x46]],
};

// Content-Type 到魔数类型的映射
const CONTENT_TYPE_MAP = {
  'image/jpeg': 'image/jpeg',
  'image/jpg': 'image/jpeg',
  'image/png': 'image/png',
  'image/gif': 'image/gif',
  'image/webp': 'image/webp',
  'image/svg+xml': 'image/svg+xml',
};

export function validateMagic(filePath, mimeType) {
  const signatures = MAGIC_SIGNATURES[mimeType];
  if (!signatures) return { valid: false, reason: 'unknown_type' };

  const fd = fs.openSync(filePath, 'r');
  const buffer = Buffer.alloc(16);
  fs.readSync(fd, buffer, 0, 16, 0);
  fs.closeSync(fd);

  for (const sig of signatures) {
    let match = true;
    for (let i = 0; i < sig.length; i++) {
      if (buffer[i] !== sig[i]) { match = false; break; }
    }
    if (match) return { valid: true };
  }
  return { valid: false, reason: 'magic_mismatch' };
}

export function detectFormat(filePath) {
  const fd = fs.openSync(filePath, 'r');
  const buffer = Buffer.alloc(16);
  fs.readSync(fd, buffer, 0, 16, 0);
  fs.closeSync(fd);

  if (buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF) return 'image/jpeg';
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4E && buffer[3] === 0x47) return 'image/png';
  if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x38) return 'image/gif';
  if (buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46) return 'image/webp';
  // SVG 检查
  const text = buffer.toString('utf8').substring(0, 100);
  if (text.includes('<svg') || text.includes('<?xml')) return 'image/svg+xml';
  return null;
}

/**
 * 交叉验证 Content-Type 和真实格式
 */
export function validateContentType(contentType, detectedFormat) {
  if (!contentType || !detectedFormat) return { valid: true, reason: 'missing_info' };

  const normalizedContentType = CONTENT_TYPE_MAP[contentType.split(';')[0].trim().toLowerCase()];
  if (!normalizedContentType) return { valid: true, reason: 'unknown_content_type' };

  // SVG 特殊处理
  if (detectedFormat === 'image/svg+xml') {
    return { valid: true, reason: 'svg_allowed' };
  }

  if (normalizedContentType !== detectedFormat) {
    return {
      valid: false,
      reason: 'content_type_mismatch',
      contentType: normalizedContentType,
      detectedFormat,
    };
  }

  return { valid: true };
}

export function sha256(filePath) {
  const data = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(data).digest('hex');
}

export class DownloadManager {
  constructor(config) {
    this.config = config;
    this.allowedHosts = new Set(config.allowedHosts || []);
    this.blockedHosts = new Set(config.blockedHosts || []);
    this.maxFileSize = config.maxFileSize || 10485760;
    this.timeout = config.timeout || 30000;
    this.retryAttempts = config.retryAttempts || 3;
    this.retryDelay = config.retryDelay || 1000;
    this.hostCounters = new Map();
  }

  isAllowedHost(url) {
    try {
      const hostname = new URL(url).hostname;
      if (this.blockedHosts.has(hostname)) return false;
      if (this.allowedHosts.size === 0) return true;
      return this.allowedHosts.has(hostname);
    } catch { return false; }
  }

  async download(url, destPath) {
    // 主机检查
    if (!this.isAllowedHost(url)) {
      return { success: false, error: 'host_not_allowed', url };
    }

    // 速率限制
    await this.rateLimit(url);

    let lastError = null;
    for (let attempt = 0; attempt < this.retryAttempts; attempt++) {
      try {
        const result = await this._downloadOnce(url, destPath);
        return result;
      } catch (e) {
        lastError = e;
        if (attempt < this.retryAttempts - 1) {
          await new Promise(r => setTimeout(r, this.retryDelay * (attempt + 1)));
        }
      }
    }
    return { success: false, error: lastError?.message || 'download_failed', url };
  }

  async _downloadOnce(url, destPath) {
    return new Promise((resolve, reject) => {
      const client = url.startsWith('https') ? https : http;
      const req = client.get(url, { timeout: this.timeout }, (res) => {
        // 重定向检查
        if (res.statusCode === 301 || res.statusCode === 302 || res.statusCode === 307 || res.statusCode === 308) {
          const location = res.headers.location;
          res.resume();
          if (location) {
            return resolve({ success: false, error: 'redirect', httpStatus: res.statusCode, redirectUrl: location, url });
          }
          return resolve({ success: false, error: 'redirect_no_location', httpStatus: res.statusCode, url });
        }

        // 状态码检查
        if (res.statusCode === 403) {
          res.resume();
          return resolve({ success: false, error: 'forbidden', httpStatus: 403, url });
        }
        if (res.statusCode === 404) {
          res.resume();
          return resolve({ success: false, error: 'not_found', httpStatus: 404, url });
        }
        if (res.statusCode === 429) {
          res.resume();
          const retryAfter = res.headers['retry-after'];
          return resolve({ success: false, error: 'rate_limited', httpStatus: 429, retryAfter, url });
        }
        if (res.statusCode >= 400) {
          res.resume();
          return resolve({ success: false, error: 'http_error', httpStatus: res.statusCode, url });
        }

        // 内容长度检查
        const contentLength = parseInt(res.headers['content-length'] || 0);
        if (contentLength > this.maxFileSize) {
          res.resume();
          return resolve({ success: false, error: 'file_too_large', url });
        }

        // 流式下载（写入临时文件，避免内存溢出）
        const tmpPath = destPath + '.tmp';
        const writeStream = fs.createWriteStream(tmpPath);
        let totalSize = 0;
        let aborted = false;

        res.on('data', (chunk) => {
          if (aborted) return;
          totalSize += chunk.length;
          if (totalSize > this.maxFileSize) {
            aborted = true;
            res.destroy();
            writeStream.destroy();
            // 清理临时文件
            try { fs.unlinkSync(tmpPath); } catch {}
            return reject(new Error('file_too_large'));
          }
          writeStream.write(chunk);
        });

        res.on('end', () => {
          if (aborted) return;
          writeStream.end(() => {
            // HTML 内容检查（HTTP 200 但返回 HTML）
            const contentType = res.headers['content-type'] || '';
            if (contentType.includes('text/html')) {
              try { fs.unlinkSync(tmpPath); } catch {}
              return resolve({ success: false, error: 'html_response', httpStatus: 200, contentType, url });
            }

            // 原子写入
            try {
              fs.renameSync(tmpPath, destPath);
            } catch (e) {
              // Windows 下 rename 可能失败，尝试 copy
              try {
                fs.copyFileSync(tmpPath, destPath);
                fs.unlinkSync(tmpPath);
              } catch (e2) {
                try { fs.unlinkSync(tmpPath); } catch {}
                return reject(new Error('rename_failed'));
              }
            }

            resolve({
              success: true,
              url,
              contentLength: totalSize,
              contentType,
              filePath: destPath,
            });
          });
        });

        res.on('error', (err) => {
          aborted = true;
          writeStream.destroy();
          try { fs.unlinkSync(tmpPath); } catch {}
          reject(err);
        });

        writeStream.on('error', (err) => {
          aborted = true;
          res.destroy();
          try { fs.unlinkSync(tmpPath); } catch {}
          reject(err);
        });
      });
      req.on('error', reject);
      req.on('timeout', () => {
        req.destroy();
        reject(new Error('timeout'));
      });
    });
  }

  async rateLimit(url) {
    const hostname = new URL(url).hostname;
    const now = Date.now();
    const counter = this.hostCounters.get(hostname) || { count: 0, resetAt: now + this.config.rateLimitInterval };

    if (now >= counter.resetAt) {
      counter.count = 0;
      counter.resetAt = now + this.config.rateLimitInterval;
    }

    if (counter.count >= (this.config.rateLimitPerHost || 10)) {
      const wait = counter.resetAt - now;
      if (wait > 0) await new Promise(r => setTimeout(r, wait));
      counter.count = 0;
      counter.resetAt = Date.now() + this.config.rateLimitInterval;
    }

    counter.count++;
    this.hostCounters.set(hostname, counter);
  }
}
