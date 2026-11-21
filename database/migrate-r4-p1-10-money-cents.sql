-- R4-P1-10: 金额最小单位迁移（元 → 分）
-- 将 REAL 类型金额字段改为 INTEGER（分）

-- 注意：此迁移需要停机维护，建议在低峰期执行
-- 执行前请备份数据库

-- 1. member 表：balance, freeze_balance 改为 INTEGER（分）
-- 由于 SQLite 不支持直接修改列类型，需要重建表

-- 创建临时表
CREATE TABLE member_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  mobile TEXT UNIQUE NOT NULL,
  email TEXT,
  username TEXT,
  password TEXT NOT NULL,
  nickname TEXT,
  avatar TEXT,
  gender INTEGER DEFAULT 0,
  level_id INTEGER DEFAULT 1,
  star_level INTEGER DEFAULT 0,
  balance INTEGER DEFAULT 0,        -- 分
  freeze_balance INTEGER DEFAULT 0, -- 分
  integral INTEGER DEFAULT 0,
  commission_income INTEGER DEFAULT 0, -- 分
  invite_code TEXT,
  inviter_id INTEGER,
  status INTEGER DEFAULT 1,
  is_demo INTEGER DEFAULT 0,
  register_ip TEXT,
  last_login_ip TEXT,
  last_login_at TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  country_code TEXT DEFAULT 'CN',
  currency_code TEXT DEFAULT 'CNY',
  last_login_time INTEGER,
  is_new_user INTEGER DEFAULT 1
);

-- 复制数据（元 → 分）
INSERT INTO member_new (
  id, mobile, email, username, password, nickname, avatar, gender,
  level_id, star_level, balance, freeze_balance, integral, commission_income,
  invite_code, inviter_id, status, is_demo, register_ip, last_login_ip,
  last_login_at, created_at, updated_at, country_code, currency_code,
  last_login_time, is_new_user
)
SELECT
  id, mobile, email, username, password, nickname, avatar, gender,
  level_id, star_level,
  CAST(ROUND(balance * 100) AS INTEGER),
  CAST(ROUND(freeze_balance * 100) AS INTEGER),
  integral,
  CAST(ROUND(commission_income * 100) AS INTEGER),
  invite_code, inviter_id, status, is_demo, register_ip, last_login_ip,
  last_login_at, created_at, updated_at, country_code, currency_code,
  last_login_time, is_new_user
FROM member;

-- 删除旧表，重命名新表
DROP TABLE member;
ALTER TABLE member_new RENAME TO member;

-- 2. money_log 表：amount, before_bal, after_bal 改为 INTEGER（分）
CREATE TABLE money_log_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id INTEGER NOT NULL,
  type TEXT NOT NULL,
  amount INTEGER NOT NULL,      -- 分
  before_bal INTEGER NOT NULL,  -- 分
  after_bal INTEGER NOT NULL,   -- 分
  remark TEXT,
  ref_no TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

INSERT INTO money_log_new (id, member_id, type, amount, before_bal, after_bal, remark, ref_no, created_at)
SELECT
  id, member_id, type,
  CAST(ROUND(amount * 100) AS INTEGER),
  CAST(ROUND(before_bal * 100) AS INTEGER),
  CAST(ROUND(after_bal * 100) AS INTEGER),
  remark, ref_no, created_at
FROM money_log;

DROP TABLE money_log;
ALTER TABLE money_log_new RENAME TO money_log;

-- 3. withdrawal 表：amount 改为 INTEGER（分）
CREATE TABLE withdrawal_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id INTEGER NOT NULL,
  amount INTEGER NOT NULL,      -- 分
  money_type TEXT DEFAULT 'balance',
  status INTEGER DEFAULT 0,
  bank_id INTEGER,
  note TEXT,
  admin_note TEXT,
  applied_at TEXT,
  handled_at TEXT
);

INSERT INTO withdrawal_new (id, member_id, amount, money_type, status, bank_id, note, admin_note, applied_at, handled_at)
SELECT
  id, member_id,
  CAST(ROUND(amount * 100) AS INTEGER),
  money_type, status, bank_id, note, admin_note, applied_at, handled_at
FROM withdrawal;

DROP TABLE withdrawal;
ALTER TABLE withdrawal_new RENAME TO withdrawal;

-- 4. blind_box_order 表：unit_price, total_price 改为 INTEGER（分）
CREATE TABLE blind_box_order_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no TEXT UNIQUE NOT NULL,
  member_id INTEGER NOT NULL,
  box_id INTEGER NOT NULL,
  buy_count INTEGER NOT NULL,
  unit_price INTEGER NOT NULL,   -- 分
  total_price INTEGER NOT NULL,  -- 分
  pay_type TEXT DEFAULT 'balance',
  coupon_id INTEGER,
  coupon_discount INTEGER DEFAULT 0, -- 分
  status INTEGER DEFAULT 0,
  version_id INTEGER,
  request_id TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  paid_at TEXT,
  drawn_at TEXT
);

INSERT INTO blind_box_order_new (
  id, order_no, member_id, box_id, buy_count, unit_price, total_price,
  pay_type, coupon_id, coupon_discount, status, version_id, request_id,
  created_at, paid_at, drawn_at
)
SELECT
  id, order_no, member_id, box_id, buy_count,
  CAST(ROUND(unit_price * 100) AS INTEGER),
  CAST(ROUND(total_price * 100) AS INTEGER),
  pay_type, coupon_id,
  CAST(ROUND(coupon_discount * 100) AS INTEGER),
  status, version_id, request_id, created_at, paid_at, drawn_at
FROM blind_box_order;

DROP TABLE blind_box_order;
ALTER TABLE blind_box_order_new RENAME TO blind_box_order;

-- 5. blind_box 表：price, original_price 改为 INTEGER（分）
CREATE TABLE blind_box_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  cover_image TEXT,
  desc_text TEXT,
  box_type INTEGER,
  price INTEGER DEFAULT 0,          -- 分
  original_price INTEGER DEFAULT 0, -- 分
  odds_group_id INTEGER,
  buy_plan_id INTEGER,
  stock INTEGER DEFAULT -1,
  sales_count INTEGER DEFAULT 0,
  status INTEGER DEFAULT 1,
  sort INTEGER DEFAULT 0,
  is_hot INTEGER DEFAULT 0,
  is_new INTEGER DEFAULT 0,
  extra_config TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  title_en TEXT,
  title_es TEXT,
  footer_image TEXT,
  label TEXT,
  label_en TEXT,
  label_es TEXT,
  integral_price INTEGER DEFAULT 0,
  integral2_dikou_rmb INTEGER DEFAULT 0,
  value_range TEXT,
  buy_data TEXT,
  buy_plan TEXT,
  freight_merge INTEGER DEFAULT 0,
  lottery_rules TEXT,
  info TEXT,
  info_en TEXT,
  info_es TEXT,
  xiaoliang INTEGER DEFAULT 0,
  baodi INTEGER DEFAULT 0,
  baodi_data TEXT,
  a_type INTEGER DEFAULT 0,
  pk_integer INTEGER DEFAULT 0,
  queue_mode INTEGER DEFAULT 0,
  open_animation INTEGER DEFAULT 0,
  match_accumulate_enabled INTEGER DEFAULT 0,
  match_accumulate_threshold INTEGER DEFAULT 0,
  match_accumulate_min INTEGER DEFAULT 0,
  match_accumulate_max INTEGER DEFAULT 0,
  lock_enabled INTEGER DEFAULT 0,
  lock_duration INTEGER DEFAULT 0,
  lock_trigger_percent INTEGER DEFAULT 0,
  tower_play_mode INTEGER DEFAULT 0,
  total_box_count INTEGER DEFAULT 0,
  is_new_user_discount INTEGER DEFAULT 0,
  lord_reward INTEGER DEFAULT 0,
  last_goods_id INTEGER,
  create_time INTEGER,
  update_time INTEGER,
  title TEXT,
  image TEXT,
  type INTEGER
);

INSERT INTO blind_box_new (
  id, name, cover_image, desc_text, box_type, price, original_price,
  odds_group_id, buy_plan_id, stock, sales_count, status, sort, is_hot, is_new,
  extra_config, created_at, updated_at, title_en, title_es, footer_image,
  label, label_en, label_es, integral_price, integral2_dikou_rmb, value_range,
  buy_data, buy_plan, freight_merge, lottery_rules, info, info_en, info_es,
  xiaoliang, baodi, baodi_data, a_type, pk_integer, queue_mode, open_animation,
  match_accumulate_enabled, match_accumulate_threshold, match_accumulate_min,
  match_accumulate_max, lock_enabled, lock_duration, lock_trigger_percent,
  tower_play_mode, total_box_count, is_new_user_discount, lord_reward,
  last_goods_id, create_time, update_time, title, image, type
)
SELECT
  id, name, cover_image, desc_text, box_type,
  CAST(ROUND(price * 100) AS INTEGER),
  CAST(ROUND(original_price * 100) AS INTEGER),
  odds_group_id, buy_plan_id, stock, sales_count, status, sort, is_hot, is_new,
  extra_config, created_at, updated_at, title_en, title_es, footer_image,
  label, label_en, label_es, integral_price, integral2_dikou_rmb, value_range,
  buy_data, buy_plan, freight_merge, lottery_rules, info, info_en, info_es,
  xiaoliang, baodi, baodi_data, a_type, pk_integer, queue_mode, open_animation,
  match_accumulate_enabled, match_accumulate_threshold, match_accumulate_min,
  match_accumulate_max, lock_enabled, lock_duration, lock_trigger_percent,
  tower_play_mode, total_box_count, is_new_user_discount, lord_reward,
  last_goods_id, create_time, update_time, title, image, type
FROM blind_box;

DROP TABLE blind_box;
ALTER TABLE blind_box_new RENAME TO blind_box;

-- 6. blind_box_goods 表：prize_value, rate 改为 INTEGER（分/万分比）
CREATE TABLE blind_box_goods_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  box_id INTEGER NOT NULL,
  goods_name TEXT NOT NULL,
  goods_image TEXT,
  goods_level INTEGER,
  rate REAL DEFAULT 0,           -- 概率保持 REAL（百分比）
  demo_rate REAL DEFAULT 0,
  star_rate REAL DEFAULT 0,
  stock INTEGER DEFAULT -1,
  prize_value INTEGER DEFAULT 0, -- 分
  sort INTEGER DEFAULT 0,
  is_guarantee INTEGER DEFAULT 0,
  status INTEGER DEFAULT 1,
  created_at TEXT DEFAULT (datetime('now')),
  name_en TEXT,
  name_es TEXT,
  image TEXT,
  odds_group_id INTEGER,
  value INTEGER DEFAULT 0,       -- 分
  level TEXT,
  probability REAL DEFAULT 0,
  probability_version_id INTEGER,
  quantity INTEGER DEFAULT 0,
  sold INTEGER DEFAULT 0,
  is_lucky INTEGER DEFAULT 0,
  is_guaranteed INTEGER DEFAULT 0,
  animation_type INTEGER DEFAULT 0,
  create_time INTEGER,
  update_time INTEGER,
  lottery_bg TEXT,
  image_bg TEXT,
  odds_title_text TEXT,
  odds_sort_text TEXT,
  row_type INTEGER DEFAULT 0,
  odds_id INTEGER,
  is_lord_certificate INTEGER DEFAULT 0,
  tower_effect INTEGER DEFAULT 0,
  odds_lottery_bg_text TEXT,
  blind_box_text TEXT,
  status_text TEXT
);

INSERT INTO blind_box_goods_new (
  id, box_id, goods_name, goods_image, goods_level, rate, demo_rate, star_rate,
  stock, prize_value, sort, is_guarantee, status, created_at, name_en, name_es,
  image, odds_group_id, value, level, probability, probability_version_id,
  quantity, sold, is_lucky, is_guaranteed, animation_type, create_time, update_time,
  lottery_bg, image_bg, odds_title_text, odds_sort_text, row_type, odds_id,
  is_lord_certificate, tower_effect, odds_lottery_bg_text, blind_box_text, status_text
)
SELECT
  id, box_id, goods_name, goods_image, goods_level, rate, demo_rate, star_rate,
  stock,
  CAST(ROUND(prize_value * 100) AS INTEGER),
  sort, is_guarantee, status, created_at, name_en, name_es,
  image, odds_group_id,
  CAST(ROUND(value * 100) AS INTEGER),
  level, probability, probability_version_id,
  quantity, sold, is_lucky, is_guaranteed, animation_type, create_time, update_time,
  lottery_bg, image_bg, odds_title_text, odds_sort_text, row_type, odds_id,
  is_lord_certificate, tower_effect, odds_lottery_bg_text, blind_box_text, status_text
FROM blind_box_goods;

DROP TABLE blind_box_goods;
ALTER TABLE blind_box_goods_new RENAME TO blind_box_goods;

-- 7. prize_record 表：prize_value 改为 INTEGER（分）
CREATE TABLE prize_record_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no TEXT NOT NULL,
  member_id INTEGER NOT NULL,
  box_id INTEGER NOT NULL,
  goods_id INTEGER NOT NULL,
  goods_name TEXT,
  goods_image TEXT,
  goods_level INTEGER,
  prize_value INTEGER DEFAULT 0, -- 分
  status INTEGER DEFAULT 0,
  exchange_integral INTEGER DEFAULT 0,
  from_give_id INTEGER,
  version_id INTEGER,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  odds_id INTEGER,
  odds_group_id INTEGER,
  snapshot_hash TEXT,
  rate_at_draw REAL,
  in_safe_box INTEGER DEFAULT 0,
  address_id INTEGER,
  goods_source_type INTEGER DEFAULT 0
);

INSERT INTO prize_record_new (
  id, order_no, member_id, box_id, goods_id, goods_name, goods_image, goods_level,
  prize_value, status, exchange_integral, from_give_id, version_id, created_at,
  updated_at, odds_id, odds_group_id, snapshot_hash, rate_at_draw, in_safe_box,
  address_id, goods_source_type
)
SELECT
  id, order_no, member_id, box_id, goods_id, goods_name, goods_image, goods_level,
  CAST(ROUND(prize_value * 100) AS INTEGER),
  status, exchange_integral, from_give_id, version_id, created_at,
  updated_at, odds_id, odds_group_id, snapshot_hash, rate_at_draw, in_safe_box,
  address_id, goods_source_type
FROM prize_record;

DROP TABLE prize_record;
ALTER TABLE prize_record_new RENAME TO prize_record;

-- 8. cdkey 表：reward_val 改为 INTEGER（分）
CREATE TABLE cdkey_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE NOT NULL,
  reward_type INTEGER DEFAULT 1,
  reward_val INTEGER DEFAULT 0, -- 分
  total INTEGER DEFAULT 0,
  used INTEGER DEFAULT 0,
  start_at INTEGER,
  end_at INTEGER,
  created_at TEXT DEFAULT (datetime('now'))
);

INSERT INTO cdkey_new (id, code, reward_type, reward_val, total, used, start_at, end_at, created_at)
SELECT
  id, code, reward_type,
  CAST(ROUND(reward_val * 100) AS INTEGER),
  total, used, start_at, end_at, created_at
FROM cdkey;

DROP TABLE cdkey;
ALTER TABLE cdkey_new RENAME TO cdkey;

-- 9. coupon_template 表：value, min_amount 改为 INTEGER（分）
CREATE TABLE coupon_template_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  type INTEGER DEFAULT 1,
  value INTEGER DEFAULT 0,      -- 分
  min_amount INTEGER DEFAULT 0, -- 分
  scope TEXT,
  total INTEGER DEFAULT 0,
  per_limit INTEGER DEFAULT 1,
  valid_days INTEGER DEFAULT 30,
  start_at INTEGER,
  end_at INTEGER,
  status INTEGER DEFAULT 1,
  created_at TEXT DEFAULT (datetime('now'))
);

INSERT INTO coupon_template_new (
  id, name, type, value, min_amount, scope, total, per_limit, valid_days,
  start_at, end_at, status, created_at
)
SELECT
  id, name, type,
  CAST(ROUND(value * 100) AS INTEGER),
  CAST(ROUND(min_amount * 100) AS INTEGER),
  scope, total, per_limit, valid_days, start_at, end_at, status, created_at
FROM coupon_template;

DROP TABLE coupon_template;
ALTER TABLE coupon_template_new RENAME TO coupon_template;

-- 10. recharge_order 表：amount 改为 INTEGER（分）
CREATE TABLE recharge_order_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no TEXT UNIQUE NOT NULL,
  member_id INTEGER NOT NULL,
  amount INTEGER NOT NULL,      -- 分
  pay_type TEXT,
  status INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now')),
  paid_at TEXT
);

INSERT INTO recharge_order_new (id, order_no, member_id, amount, pay_type, status, created_at, paid_at)
SELECT
  id, order_no, member_id,
  CAST(ROUND(amount * 100) AS INTEGER),
  pay_type, status, created_at, paid_at
FROM recharge_order;

DROP TABLE recharge_order;
ALTER TABLE recharge_order_new RENAME TO recharge_order;

-- 验证
SELECT 'member' as tbl, COUNT(*) as cnt FROM member
UNION ALL SELECT 'money_log', COUNT(*) FROM money_log
UNION ALL SELECT 'withdrawal', COUNT(*) FROM withdrawal
UNION ALL SELECT 'blind_box_order', COUNT(*) FROM blind_box_order
UNION ALL SELECT 'blind_box', COUNT(*) FROM blind_box
UNION ALL SELECT 'blind_box_goods', COUNT(*) FROM blind_box_goods
UNION ALL SELECT 'prize_record', COUNT(*) FROM prize_record
UNION ALL SELECT 'cdkey', COUNT(*) FROM cdkey
UNION ALL SELECT 'coupon_template', COUNT(*) FROM coupon_template
UNION ALL SELECT 'recharge_order', COUNT(*) FROM recharge_order;
