-- R11 初始迁移脚本
-- 创建核心表结构

CREATE TABLE IF NOT EXISTS member (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  mobile TEXT UNIQUE,
  email TEXT UNIQUE,
  username TEXT UNIQUE,
  password TEXT NOT NULL,
  nickname TEXT,
  avatar TEXT,
  gender INTEGER DEFAULT 0,
  level_id INTEGER DEFAULT 1,
  star_level INTEGER DEFAULT 0,
  balance INTEGER DEFAULT 0,
  freeze_balance INTEGER DEFAULT 0,
  integral INTEGER DEFAULT 0,
  commission_income INTEGER DEFAULT 0,
  invite_code TEXT UNIQUE,
  inviter_id INTEGER,
  status INTEGER DEFAULT 1,
  is_demo INTEGER DEFAULT 0,
  currency_code TEXT DEFAULT 'CNY',
  timezone TEXT DEFAULT 'Asia/Shanghai',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS blind_box (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  cover_image TEXT,
  box_type TEXT,
  price INTEGER DEFAULT 0,
  odds_group_id INTEGER,
  stock INTEGER DEFAULT -1,
  status INTEGER DEFAULT 1,
  type INTEGER DEFAULT 1,
  a_type INTEGER DEFAULT 1,
  queue_mode INTEGER DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS blind_box_order (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no TEXT UNIQUE NOT NULL,
  member_id INTEGER NOT NULL,
  box_id INTEGER NOT NULL,
  buy_count INTEGER DEFAULT 1,
  unit_price INTEGER DEFAULT 0,
  total_price INTEGER DEFAULT 0,
  pay_type INTEGER DEFAULT 1,
  status INTEGER DEFAULT 1,
  version_id INTEGER,
  request_id TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  paid_at TEXT,
  drawn_at TEXT
);

CREATE TABLE IF NOT EXISTS prize_record (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no TEXT NOT NULL,
  member_id INTEGER NOT NULL,
  box_id INTEGER NOT NULL,
  goods_id INTEGER,
  goods_name TEXT,
  goods_image TEXT,
  goods_level TEXT,
  prize_value INTEGER DEFAULT 0,
  status INTEGER DEFAULT 0,
  version_id INTEGER,
  odds_id INTEGER,
  odds_group_id INTEGER,
  snapshot_hash TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_member_email ON member(email);
CREATE INDEX IF NOT EXISTS idx_order_member ON blind_box_order(member_id);
CREATE INDEX IF NOT EXISTS idx_order_no ON blind_box_order(order_no);
CREATE INDEX IF NOT EXISTS idx_prize_order ON prize_record(order_no);
CREATE INDEX IF NOT EXISTS idx_prize_member ON prize_record(member_id);
