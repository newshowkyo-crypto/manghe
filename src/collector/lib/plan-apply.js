/**
 * 映射计划与应用模块
 * R3-P1-06：安全应用流程（备份、隔离验证、变更清单）
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createRequire } from 'module';
import { pathToFileURL } from 'url';
import { fileURLToPath } from 'url';
import { Manifest } from './manifest.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * 生成映射计划：将 manifest 中的 downloaded 记录映射到 goods
 * @returns {Array} 映射计划记录
 */
export function generatePlan(runDir, sourceGoodsPath) {
  const manifest = new Manifest(runDir).load();
  const source = JSON.parse(fs.readFileSync(sourceGoodsPath, 'utf8'));

  // 建立 source goods 索引
  const goodsIndex = new Map();
  for (const g of source.goods || []) {
    goodsIndex.set(String(g.id), g);
  }

  const plan = [];
  for (const record of manifest.getByStatus('downloaded')) {
    if (record.entity_type !== 'goods' || record.field !== 'goods_image') continue;

    const sourceGoods = goodsIndex.get(String(record.entity_id));
    if (!sourceGoods) continue;

    plan.push({
      goods_id: record.entity_id,
      entity_type: record.entity_type,
      field: record.field,
      source_file: record.source_file,
      source_json_pointer: record.source_json_pointer,
      source_url: record.original_url,
      local_path: record.local_path,
      published_path: record.published_path || null,
      content_sha256: record.content_sha256,
      detected_format: record.detected_format,
      content_length: record.content_length,
      source_blind_box_id: sourceGoods.blind_box_id,
      source_odds_id: sourceGoods.odds_id,
      action: 'update_goods_image',
    });
  }

  return plan;
}

/**
 * 保存映射计划
 */
export function savePlan(runDir, plan) {
  const planPath = path.join(runDir, 'plan.json');
  fs.writeFileSync(planPath, JSON.stringify({
    generated_at: new Date().toISOString(),
    total: plan.length,
    plan,
  }, null, 2));
  return planPath;
}

/**
 * 备份数据库
 */
export function backupDatabase(dbPath, backupDir) {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(backupDir, `backup-${timestamp}.db`);
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }
  fs.copyFileSync(dbPath, backupPath);
  return backupPath;
}

/**
 * 应用映射计划到数据库
 * @param {object} db - better-sqlite3 实例
 * @param {Array} plan - 映射计划
 * @param {object} options - 选项
 * @returns {object} 应用结果统计
 */
export function applyPlan(db, plan, options = {}) {
  const stats = { updated: 0, skipped: 0, failed: 0, errors: [], changes: [] };
  const dryRun = options.dryRun || false;

  // 获取当前数据库状态
  const currentStmt = db.prepare('SELECT id, goods_image FROM blind_box_goods WHERE id = ?');
  const updateStmt = db.prepare('UPDATE blind_box_goods SET goods_image = ? WHERE id = ?');

  const processPlan = () => {
    for (const item of plan) {
      try {
        const current = currentStmt.get(item.goods_id);
        if (!current) {
          stats.skipped++;
          continue;
        }

        // 记录变更
        stats.changes.push({
          goods_id: item.goods_id,
          old_path: current.goods_image,
          new_path: item.local_path,
          source_url: item.source_url,
          hash: item.content_sha256,
        });

        if (!dryRun) {
          const result = updateStmt.run(item.local_path, item.goods_id);
          if (result.changes > 0) {
            stats.updated++;
          } else {
            stats.skipped++;
          }
        } else {
          stats.updated++;
        }
      } catch (e) {
        stats.failed++;
        stats.errors.push({ goods_id: item.goods_id, error: e.message });
      }
    }
  };

  if (dryRun) {
    processPlan();
  } else {
    const tx = db.transaction(processPlan);
    tx();
  }

  return stats;
}

/**
 * 生成变更清单
 */
export function generateChangeList(stats, runDir) {
  const changeList = {
    generated_at: new Date().toISOString(),
    total_changes: stats.changes.length,
    changes: stats.changes,
  };

  const changeListPath = path.join(runDir, 'change-list.json');
  fs.writeFileSync(changeListPath, JSON.stringify(changeList, null, 2));
  return changeListPath;
}

/**
 * 生成失败记录报告
 */
export function generateFailureReport(runDir) {
  const manifest = new Manifest(runDir).load();
  const failures = manifest.records.filter(r =>
    r.status === 'failed' || r.status === 'forbidden' ||
    r.status === 'not_found' || r.status === 'invalid_url' ||
    r.status === 'invalid_type' || r.status === 'html_response' ||
    r.status === 'rate_limited'
  );

  const byError = {};
  for (const f of failures) {
    const key = f.error_class || f.status;
    byError[key] = (byError[key] || 0) + 1;
  }

  return { total: failures.length, byError, failures };
}

/**
 * 验证隔离库应用结果
 */
export function verifyIsolatedDb(dbPath, plan) {
  const apiIndexPath = path.resolve(__dirname, '../../api/index.js');
  const require = createRequire(pathToFileURL(apiIndexPath));
  const Database = require('better-sqlite3');
  const db = new Database(dbPath, { readonly: true });

  const results = {
    total: plan.length,
    verified: 0,
    mismatched: 0,
    missing: 0,
    details: [],
  };

  const stmt = db.prepare('SELECT goods_image FROM blind_box_goods WHERE id = ?');

  for (const item of plan) {
    const row = stmt.get(item.goods_id);
    if (!row) {
      results.missing++;
      results.details.push({ goods_id: item.goods_id, status: 'missing' });
    } else if (row.goods_image === item.local_path) {
      results.verified++;
      results.details.push({ goods_id: item.goods_id, status: 'verified' });
    } else {
      results.mismatched++;
      results.details.push({
        goods_id: item.goods_id,
        status: 'mismatched',
        expected: item.local_path,
        actual: row.goods_image,
      });
    }
  }

  db.close();
  return results;
}
