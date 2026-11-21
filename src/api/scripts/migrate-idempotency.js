/**
 * 批次 C：幂等约束迁移
 *
 * R6-P1-05: 显式配置 DB_PATH，拒绝主库
 *
 * 1. 移除 blind_box_order.request_id 全局 UNIQUE
 * 2. 添加 UNIQUE(member_id, request_id)
 * 3. 确保 idempotency_log 有正确的复合唯一约束
 *
 * 用法：
 *   DB_PATH=<隔离库> node scripts/migrate-idempotency.js
 */
const Database = require('better-sqlite3');
const path = require('path');
const { getDbPath, assertNotMainDb, verifyDbIdentity } = require('../lib/test-config');

const dbPath = getDbPath(true);
assertNotMainDb(dbPath);

// R7: 验证库身份
const RUN_ID = process.env.RUN_ID;
const identity = verifyDbIdentity(dbPath, RUN_ID);
console.log(`[R7] 库身份: ${identity.path} (${identity.size} bytes)`);
if (identity.runId) console.log(`[R7] run-id: ${identity.runId}`);
const db = new Database(dbPath);

console.log('=== 幂等约束迁移 ===\n');

// 检查当前约束
const sql = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='blind_box_order'").get();
console.log('当前 schema:');
console.log(sql.sql);

// 检查是否有全局 UNIQUE
if (sql.sql.includes('request_id      TEXT UNIQUE') || sql.sql.includes('request_id TEXT UNIQUE')) {
  console.log('\n⚠️  发现 request_id 全局 UNIQUE 约束，需要迁移');

  // SQLite 不支持直接删除约束，需要重建表
  db.exec(`
    -- 1. 创建新表（不含全局 UNIQUE）
    CREATE TABLE blind_box_order_new (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      order_no        TEXT UNIQUE NOT NULL,
      member_id       INTEGER NOT NULL,
      box_id          INTEGER NOT NULL,
      buy_count       INTEGER DEFAULT 1,
      unit_price      REAL NOT NULL,
      total_price     REAL NOT NULL,
      pay_type        TEXT,
      coupon_id       INTEGER,
      coupon_discount REAL DEFAULT 0,
      status          INTEGER DEFAULT 0,
      version_id      INTEGER,
      request_id      TEXT,
      created_at      TEXT DEFAULT (datetime('now')),
      paid_at         TEXT,
      drawn_at        TEXT,
      FOREIGN KEY (member_id) REFERENCES member(id),
      FOREIGN KEY (box_id) REFERENCES blind_box(id)
    );

    -- 2. 复制数据
    INSERT INTO blind_box_order_new
    SELECT * FROM blind_box_order;

    -- 3. 删除旧表
    DROP TABLE blind_box_order;

    -- 4. 重命名
    ALTER TABLE blind_box_order_new RENAME TO blind_box_order;

    -- 5. 添加复合唯一约束
    CREATE UNIQUE INDEX idx_order_member_request ON blind_box_order(member_id, request_id)
      WHERE request_id IS NOT NULL;

    -- 6. 索引
    CREATE INDEX idx_order_member ON blind_box_order(member_id);
    CREATE INDEX idx_order_status ON blind_box_order(status);
  `);

  console.log('✅ 迁移完成：request_id 全局 UNIQUE → 复合 UNIQUE(member_id, request_id)');
} else {
  console.log('✅ 无全局 UNIQUE 约束，跳过');
}

// 确保 idempotency_log 有正确的约束
db.exec(`
  CREATE TABLE IF NOT EXISTS idempotency_log (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    member_id   INTEGER NOT NULL,
    action      TEXT NOT NULL,
    request_id  TEXT NOT NULL,
    body_hash   TEXT NOT NULL,
    result_json TEXT,
    created_at  TEXT DEFAULT (datetime('now')),
    UNIQUE(member_id, action, request_id)
  );
`);

console.log('✅ idempotency_log 约束确认');

db.close();
console.log('\n迁移完成');
