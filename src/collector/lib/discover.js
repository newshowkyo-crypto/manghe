/**
 * 发现模块：从多个来源收集素材 URL
 * R3-P1-06：扩展支持全部 5 类来源
 */
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { pathToFileURL } from 'url';

/**
 * 1. 从 source_goods.json 发现素材
 */
export function discoverFromSourceGoods(config) {
  const records = [];
  const sourcePath = path.resolve(config.projectRoot, config.sources.source_goods);
  if (!fs.existsSync(sourcePath)) {
    console.warn(`⚠️ source_goods.json not found: ${sourcePath}`);
    return records;
  }

  const data = JSON.parse(fs.readFileSync(sourcePath, 'utf8'));

  // 1. 奖品图片
  for (const goods of data.goods || []) {
    if (goods.goods_image) {
      records.push({
        source_file: 'source_goods.json',
        source_json_pointer: `/goods/${goods.id}`,
        entity_type: 'goods',
        entity_id: goods.id,
        field: 'goods_image',
        original_url: goods.goods_image,
        blind_box_id: goods.blind_box_id,
        goods_id: goods.goods_id,
        odds_id: goods.odds_id,
      });
    }
    if (goods.image) {
      records.push({
        source_file: 'source_goods.json',
        source_json_pointer: `/goods/${goods.id}`,
        entity_type: 'goods',
        entity_id: goods.id,
        field: 'image',
        original_url: goods.image,
      });
    }
  }

  // 2. 等级图片
  for (const odds of data.odds || []) {
    for (const field of ['image', 'image_bg', 'lottery_bg']) {
      if (odds[field]) {
        records.push({
          source_file: 'source_goods.json',
          source_json_pointer: `/odds/${odds.id}`,
          entity_type: 'odds',
          entity_id: odds.id,
          field,
          original_url: odds[field],
        });
      }
    }
  }

  // 3. 盒子图片
  for (const box of data.boxes || []) {
    for (const field of ['cover_image', 'image', 'image_bg']) {
      if (box[field]) {
        records.push({
          source_file: 'source_goods.json',
          source_json_pointer: `/boxes/${box.id}`,
          entity_type: 'box',
          entity_id: box.id,
          field,
          original_url: box[field],
        });
      }
    }
  }

  // 4. imageUrls（全局图片池）
  for (const url of data.imageUrls || []) {
    records.push({
      source_file: 'source_goods.json',
      source_json_pointer: '/imageUrls',
      entity_type: 'global',
      entity_id: 'pool',
      field: 'image',
      original_url: url,
    });
  }

  return records;
}

/**
 * 2. 从 odds_all.json 发现素材
 */
export function discoverFromOddsAll(config) {
  const records = [];
  const sourcePath = path.resolve(config.projectRoot, config.sources.odds_all);
  if (!fs.existsSync(sourcePath)) {
    console.warn(`⚠️ odds_all.json not found: ${sourcePath}`);
    return records;
  }

  const data = JSON.parse(fs.readFileSync(sourcePath, 'utf8'));
  const odds = Array.isArray(data) ? data : (data.odds || []);

  for (const oddsItem of odds) {
    for (const field of ['image', 'image_bg', 'lottery_bg']) {
      if (oddsItem[field]) {
        records.push({
          source_file: 'odds_all.json',
          source_json_pointer: `/odds/${oddsItem.id}`,
          entity_type: 'odds',
          entity_id: oddsItem.id,
          field,
          original_url: oddsItem[field],
        });
      }
    }
  }

  return records;
}

/**
 * 3. 从 H5 探查结果发现素材（dom.json, net.json）
 */
export function discoverFromH5Probe(config) {
  const records = [];
  const h5Dir = path.resolve(config.projectRoot, 'src/probe/out/h5');
  if (!fs.existsSync(h5Dir)) {
    console.warn(`⚠️ H5 probe dir not found: ${h5Dir}`);
    return records;
  }

  const pages = fs.readdirSync(h5Dir).filter(d => {
    return fs.statSync(path.join(h5Dir, d)).isDirectory();
  });

  for (const page of pages) {
    const pageDir = path.join(h5Dir, page);

    // dom.json: img/srcset, CSS background-image
    const domPath = path.join(pageDir, 'dom.json');
    if (fs.existsSync(domPath)) {
      try {
        const dom = JSON.parse(fs.readFileSync(domPath, 'utf8'));
        const images = new Set();

        // 提取 img src 和 srcset
        for (const el of dom.elements || dom.images || []) {
          if (el.src && el.src.startsWith('http')) images.add(el.src);
          if (el.srcset) {
            for (const part of el.srcset.split(',')) {
              const url = part.trim().split(/\s+/)[0];
              if (url && url.startsWith('http')) images.add(url);
            }
          }
          if (el.style && el.style.backgroundImage) {
            const match = el.style.backgroundImage.match(/url\(['"]?([^'")]+)['"]?\)/);
            if (match && match[1] && match[1].startsWith('http')) images.add(match[1]);
          }
        }

        for (const url of images) {
          records.push({
            source_file: `h5/${page}/dom.json`,
            source_json_pointer: '/images',
            entity_type: 'h5_dom',
            entity_id: page,
            field: 'image',
            original_url: url,
          });
        }
      } catch (e) {
        console.warn(`⚠️ Failed to parse dom.json for ${page}: ${e.message}`);
      }
    }

    // net.json: 网络请求中的图片
    const netPath = path.join(pageDir, 'net.json');
    if (fs.existsSync(netPath)) {
      try {
        const net = JSON.parse(fs.readFileSync(netPath, 'utf8'));
        const images = new Set();

        for (const req of net.requests || net || []) {
          if (req.url && req.url.startsWith('http') && isImageUrl(req.url)) {
            images.add(req.url);
          }
        }

        for (const url of images) {
          records.push({
            source_file: `h5/${page}/net.json`,
            source_json_pointer: '/requests',
            entity_type: 'h5_net',
            entity_id: page,
            field: 'image',
            original_url: url,
          });
        }
      } catch (e) {
        console.warn(`⚠️ Failed to parse net.json for ${page}: ${e.message}`);
      }
    }
  }

  return records;
}

/**
 * 4. 从原版 H5 源码发现静态资源
 */
export function discoverFromH5Source(config) {
  const records = [];
  const sourceDir = config.h5SourceDir || 'E:/逆向/github/v6max-probe';
  if (!fs.existsSync(sourceDir)) {
    console.warn(`⚠️ H5 source dir not found: ${sourceDir}`);
    return records;
  }

  // 扫描 JS 文件中的静态资源 URL
  const extensions = ['.js', '.json', '.html', '.css'];
  const staticExts = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.ico', '.woff', '.woff2', '.ttf', '.mp3', '.mp4', '.json'];

  function scanFile(filePath) {
    if (!fs.statSync(filePath).isFile()) return;
    if (!extensions.includes(path.extname(filePath).toLowerCase())) return;

    const content = fs.readFileSync(filePath, 'utf8');
    const urlPattern = /['"](https?:\/\/[^'"]+\.(?:png|jpg|jpeg|gif|webp|svg|ico|woff2?|ttf|mp3|mp4))['"]/gi;
    const localPattern = /['"]\/?static\/[^'"]+\.(?:png|jpg|jpeg|gif|webp|svg|ico|woff2?|ttf|mp3|mp4)['"]/gi;

    let match;
    while ((match = urlPattern.exec(content)) !== null) {
      records.push({
        source_file: path.relative(sourceDir, filePath),
        source_json_pointer: '/static',
        entity_type: 'h5_static',
        entity_id: 'source',
        field: 'asset',
        original_url: match[1],
      });
    }

    while ((match = localPattern.exec(content)) !== null) {
      records.push({
        source_file: path.relative(sourceDir, filePath),
        source_json_pointer: '/static',
        entity_type: 'h5_static',
        entity_id: 'source',
        field: 'asset',
        original_url: match[0].replace(/['"]/g, ''),
        is_local_path: true,
      });
    }
  }

  function walkDir(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walkDir(fullPath);
      } else {
        scanFile(fullPath);
      }
    }
  }

  try {
    walkDir(sourceDir);
  } catch (e) {
    console.warn(`⚠️ Failed to scan H5 source: ${e.message}`);
  }

  return records;
}

/**
 * 5. 从后台样本发现素材
 */
export function discoverFromAdminSamples(config) {
  const records = [];
  const dbPath = path.resolve(config.projectRoot, config.database || 'database/v6max.db');
  if (!fs.existsSync(dbPath)) {
    console.warn(`⚠️ Database not found: ${dbPath}`);
    return records;
  }

  // 使用 API 目录的 better-sqlite3
  const apiIndexPath = path.resolve(config.projectRoot, 'src/api/index.js');
  const require = createRequire(pathToFileURL(apiIndexPath));
  const Database = require('better-sqlite3');
  const db = new Database(dbPath, { readonly: true });

  const tables = [
    { table: 'advert', fields: ['image', 'link'] },
    { table: 'front_button', fields: ['icon', 'image'] },
    { table: 'sys_config', fields: ['value'] },
    { table: 'upload_file', fields: ['path', 'url'] },
    { table: 'upload_files', fields: ['path', 'url'] },
    { table: 'agreement', fields: [] },
    { table: 'news', fields: ['cover', 'image'] },
    { table: 'blind_box', fields: ['cover_image', 'image'] },
    { table: 'blind_box_goods', fields: ['goods_image', 'image', 'image_bg', 'lottery_bg'] },
  ];

  for (const { table, fields } of tables) {
    try {
      // 检查表是否存在
      const tableExists = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name = ?").get(table);
      if (!tableExists) continue;

      const columns = db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name);
      const validFields = fields.filter(f => columns.includes(f));
      if (!validFields.length) continue;

      const rows = db.prepare(`SELECT ${validFields.join(', ')} FROM ${table} WHERE ${validFields.map(f => `${f} IS NOT NULL AND ${f} != ''`).join(' OR ')}`).all();

      for (const row of rows) {
        for (const field of validFields) {
          const value = row[field];
          if (!value) continue;

          // 可能是 URL 或路径
          if (typeof value === 'string' && (value.startsWith('http') || value.startsWith('/assets/') || value.startsWith('/static/'))) {
            records.push({
              source_file: `db:${table}`,
              source_json_pointer: `/${table}/${row.id}`,
              entity_type: 'admin_sample',
              entity_id: `${table}_${row.id}`,
              field,
              original_url: value,
              is_db_path: !value.startsWith('http'),
            });
          }
        }
      }
    } catch (e) {
      // 表可能不存在或结构不同，跳过
    }
  }

  db.close();
  return records;
}

function isImageUrl(url) {
  return /\.(png|jpg|jpeg|gif|webp|svg|ico)(\?|$)/i.test(url);
}

/**
 * 汇总所有来源的发现
 */
export function discoverAll(config) {
  const records = [
    ...discoverFromSourceGoods(config),
    ...discoverFromOddsAll(config),
    ...discoverFromH5Probe(config),
    ...discoverFromH5Source(config),
    ...discoverFromAdminSamples(config),
  ];

  // 去重：按 entity_type + entity_id + field + original_url
  const seen = new Set();
  const unique = [];
  for (const r of records) {
    const key = `${r.entity_type}:${r.entity_id}:${r.field}:${r.original_url}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(r);
    }
  }

  return unique;
}
