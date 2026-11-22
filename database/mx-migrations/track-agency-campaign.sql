-- MX 二开迁移 004 SQL 源稿（J03）：追踪/裂变/活动引擎/fair 种子 全部表结构
-- 执行器：src/api/migrations/004_mx_track_agency_campaign.js（幂等：全部 IF NOT EXISTS）
-- 金额一律 MXN 整数分（BIGINT）；rate/odds 用 bps。

-- M11/M21 归因主表：click_id 全透传（红线 11），原始值永不重建
CREATE TABLE IF NOT EXISTS attribution (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  click_id    TEXT UNIQUE,
  ref_code    TEXT,
  campaign    TEXT,
  ad_id       TEXT,
  zone        TEXT,
  creative    TEXT,
  ttclid      TEXT,
  fbclid      TEXT,
  gclid       TEXT,
  utm_source  TEXT,
  utm_medium  TEXT,
  ip          TEXT,
  ua          TEXT,
  device_fp   TEXT,
  member_id   INTEGER,
  landing     TEXT,               -- store|store_click|main|short_link
  country     TEXT,               -- E03 投流国别（ctry query/X-Geo-Country/geoip，MX 兜底；存量库走 018 ALTER）
  pixel_id    TEXT,               -- 归因编排 026：投放系统点击级像素/转化 ID（?pixel_ID=；存量库走 026 ALTER）
  ad_type     TEXT,               -- 026：投放平台类型（?adType= facebook/tiktok/google/…）
  random_click TEXT,              -- 026：投放系统点击归因串（?random=，回传宏 {random}）
  callback_url TEXT,              -- 026：联盟回传 URL（?callback=，转化时调用）
  created_at  TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_attr_member ON attribution(member_id);
CREATE INDEX IF NOT EXISTS idx_attr_campaign ON attribution(campaign);

-- M11 短链：slug 6-8 位唯一，302 目标可编辑可暂停
CREATE TABLE IF NOT EXISTS track_link (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  slug        TEXT UNIQUE NOT NULL,
  target_url  TEXT NOT NULL,
  label       TEXT,
  channel     TEXT,               -- richads|pop|tiktok|meta|kol|other
  kol_code    TEXT,
  status      TEXT DEFAULT 'active',  -- active|paused
  created_by  TEXT,
  created_at  TEXT DEFAULT (datetime('now'))
);

-- M11 回传配置：key-value（JSON），凭证/事件映射/去重/测试码/TRACK_MOCK 全在这
CREATE TABLE IF NOT EXISTS track_settings (
  key         TEXT PRIMARY KEY,
  value       TEXT,               -- JSON
  updated_at  TEXT DEFAULT (datetime('now'))
);

-- M11 事件回传日志：event_id 全局唯一 = browser+server 双回传去重（红线）
CREATE TABLE IF NOT EXISTS track_event_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  event       TEXT,               -- Register|FirstDeposit|FirstOpen|Purchase|Recycle|ROAS_UPDATE|postback_out|guard
  click_id    TEXT,
  member_id   INTEGER,
  value       BIGINT DEFAULT 0,   -- 净充值口径 MXN 分
  event_id    TEXT UNIQUE,
  channel     TEXT,
  status      TEXT DEFAULT 'pending',  -- pending|mock|sent|failed
  response    TEXT,
  created_at  TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_telog_event ON track_event_log(event, created_at);

-- M9/M12 KOL/主播专属码：按码费率可配
CREATE TABLE IF NOT EXISTS kol_code (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  code            TEXT UNIQUE NOT NULL,
  alias           TEXT,
  owner_member_id INTEGER,
  rate_bps        INTEGER DEFAULT 3000,  -- 返佣比例 bps
  status          TEXT DEFAULT 'active',
  created_at      TEXT DEFAULT (datetime('now'))
);

-- M12 三级代理关系：path 物化路径（如 1/23/45），环检测靠它
CREATE TABLE IF NOT EXISTS agency_relation (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id  INTEGER UNIQUE NOT NULL,
  parent_id  INTEGER,
  level      INTEGER DEFAULT 1,   -- 1..3
  path       TEXT,                -- "1/23/45"
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_agency_parent ON agency_relation(parent_id);

-- M12 佣金台账：frozen 期间不入 balance（解冻才入，红线 A1 兼容）
CREATE TABLE IF NOT EXISTS commission_ledger_mx (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id     INTEGER NOT NULL,      -- 得佣代理
  from_member_id INTEGER NOT NULL,     -- 净充值的下级
  base_amount   BIGINT NOT NULL,       -- 净充值 MXN 分
  rate_bps      INTEGER NOT NULL,
  commission    BIGINT NOT NULL,
  status        TEXT DEFAULT 'frozen', -- frozen|settled|cancelled
  unfreeze_at   TEXT,                  -- T+24h
  cancel_reason TEXT,
  currency      TEXT DEFAULT 'MXN',  -- E10 佣金记账币种（下级充值币种；存量库走 022 ALTER）
  created_at    TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_comm_member ON commission_ledger_mx(member_id, status);
CREATE INDEX IF NOT EXISTS idx_comm_from ON commission_ledger_mx(from_member_id, created_at);

-- M14/M17/M19 活动引擎配置：一切金额/文案/时段/开关配置驱动，禁止硬编码
CREATE TABLE IF NOT EXISTS campaign_config (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  key          TEXT UNIQUE NOT NULL,
  name         TEXT,
  category     TEXT,                -- coldstart|evergreen|extension|popup|agency
  enabled      INTEGER DEFAULT 0,
  config       TEXT,                -- JSON 全参数
  budget_total BIGINT DEFAULT 0,
  budget_used  BIGINT DEFAULT 0,
  start_at     TEXT,
  end_at       TEXT,
  updated_at   TEXT DEFAULT (datetime('now'))
);

-- M14 参与记录：免费类活动 device 级频控靠 (config_key, device_fp)
CREATE TABLE IF NOT EXISTS campaign_participation (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  config_key  TEXT NOT NULL,
  member_id   INTEGER,
  device_fp   TEXT,
  joined_at   TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_cp_key_member ON campaign_participation(config_key, member_id);
CREATE INDEX IF NOT EXISTS idx_cp_key_device ON campaign_participation(config_key, device_fp, joined_at);

-- M14 发放流水：只允许 pool=balance（红线 A1：赠送不可提）
CREATE TABLE IF NOT EXISTS campaign_reward_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  config_key TEXT NOT NULL,
  member_id  INTEGER NOT NULL,
  amount     BIGINT NOT NULL,
  pool       TEXT DEFAULT 'balance',  -- 白名单校验：balance 唯一合法值
  biz_ref    TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_crl_key ON campaign_reward_log(config_key, created_at);

-- M4 provably fair 种子池：active 公示 hash，retired 后原文可复算
CREATE TABLE IF NOT EXISTS fair_seed (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  server_seed TEXT NOT NULL,
  seed_hash  TEXT NOT NULL,
  status     TEXT DEFAULT 'active',   -- active|retired
  created_at TEXT DEFAULT (datetime('now')),
  retired_at TEXT
);

-- M4 开盒记录：open_id 可复算凭证（J05 写入，J07 公示页读取）
CREATE TABLE IF NOT EXISTS fair_open_record (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  open_id        TEXT UNIQUE NOT NULL,
  member_id      INTEGER NOT NULL,
  box_id         INTEGER NOT NULL,
  server_seed_id INTEGER NOT NULL,
  client_seed    TEXT NOT NULL,
  nonce          INTEGER NOT NULL,
  ticket         INTEGER NOT NULL,
  goods_id       INTEGER NOT NULL,
  created_at     TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_for_member ON fair_open_record(member_id, box_id);
