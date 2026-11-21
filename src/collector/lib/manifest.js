/**
 * Manifest 管理模块
 * R3-P1-06：支持内容去重、schema 版本、增量保存
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const SCHEMA_VERSION = '2.0';

export class Manifest {
  constructor(runDir) {
    this.runDir = runDir;
    this.manifestPath = path.join(runDir, 'manifest.json');
    this.records = [];
    this.contentIndex = new Map(); // sha256 -> record
    this.loaded = false;
  }

  load() {
    if (fs.existsSync(this.manifestPath)) {
      const raw = fs.readFileSync(this.manifestPath, 'utf8');
      try {
        const data = JSON.parse(raw);
        this.records = data.records || [];
        this.schemaVersion = data.schema_version || '1.0';
        // 重建内容索引
        for (const r of this.records) {
          if (r.content_sha256) {
            this.contentIndex.set(r.content_sha256, r);
          }
        }
        this.loaded = true;
      } catch (e) {
        console.warn(`⚠️ Failed to parse manifest: ${e.message}`);
        this.records = [];
      }
    }
    return this;
  }

  save() {
    const data = {
      schema_version: SCHEMA_VERSION,
      run_id: this.runId,
      updated_at: new Date().toISOString(),
      record_count: this.records.length,
      stats: this.getStats(),
      records: this.records,
    };
    // 原子写入
    const tmpPath = this.manifestPath + '.tmp';
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2));
    fs.renameSync(tmpPath, this.manifestPath);
  }

  addRecord(record) {
    // 去重：按 source_file + entity_type + entity_id + field
    const key = `${record.source_file}:${record.entity_type}:${record.entity_id}:${record.field}`;
    const existing = this.records.find(r =>
      `${r.source_file}:${r.entity_type}:${r.entity_id}:${r.field}` === key
    );
    if (existing) {
      // 更新
      Object.assign(existing, record);
      // 更新内容索引（保留第一个）
      if (record.content_sha256 && !this.contentIndex.has(record.content_sha256)) {
        this.contentIndex.set(record.content_sha256, existing);
      }
    } else {
      this.records.push(record);
      if (record.content_sha256 && !this.contentIndex.has(record.content_sha256)) {
        this.contentIndex.set(record.content_sha256, record);
      }
    }
    return this;
  }

  findRecord(entityType, entityId, field) {
    return this.records.find(r =>
      r.entity_type === entityType && r.entity_id === entityId && r.field === field
    );
  }

  findByContentHash(sha256) {
    return this.contentIndex.get(sha256);
  }

  getByStatus(status) {
    return this.records.filter(r => r.status === status);
  }

  getStats() {
    const stats = {
      total: this.records.length,
      downloaded: 0,
      deduped: 0,
      placeholder: 0,
      forbidden: 0,
      not_found: 0,
      failed: 0,
      invalid_type: 0,
      invalid_url: 0,
      rate_limited: 0,
      html_response: 0,
      redirect: 0,
      unverified: 0,
    };
    for (const r of this.records) {
      if (stats[r.status] !== undefined) stats[r.status]++;
      else if (r.status === 'failed') stats.failed++;
    }
    // 计算唯一内容数
    stats.unique_content = this.contentIndex.size;
    return stats;
  }
}

export function createRunDir(baseDir, runId) {
  const runDir = path.join(baseDir, runId);
  if (!fs.existsSync(runDir)) {
    fs.mkdirSync(runDir, { recursive: true });
  }
  return runDir;
}

export function generateRunId() {
  return new Date().toISOString().replace(/[:.]/g, '-').substring(0, 19);
}
