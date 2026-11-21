/**
 * 配置加载模块
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function loadConfig(configPath) {
  // configPath 可能是绝对路径、相对 cwd 路径，或相对 collector 目录
  let fullPath;
  if (!configPath) {
    fullPath = path.resolve(__dirname, '..', 'collector.config.json');
  } else if (path.isAbsolute(configPath)) {
    fullPath = configPath;
  } else {
    // 尝试从 cwd 和 collector 目录解析
    const cwdPath = path.resolve(process.cwd(), configPath);
    const collectorPath = path.resolve(__dirname, '..', configPath);
    fullPath = fs.existsSync(cwdPath) ? cwdPath : collectorPath;
  }
  if (!fs.existsSync(fullPath)) {
    fullPath = path.resolve(__dirname, '..', 'collector.config.json');
  }
  const raw = fs.readFileSync(fullPath, 'utf8');
  const config = JSON.parse(raw);
  config.projectRoot = path.resolve(__dirname, '..', config.projectRoot);
  return config;
}

export function resolvePath(config, ...segments) {
  return path.resolve(config.projectRoot, ...segments);
}

export function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}
