-- =============================================
-- MySQL 迁移脚本
-- 生成时间: 2026-11-08T11:53:46.483Z
-- 源数据库: sqlite (E:\逆向\1\docs\evidence\r6-s01-20261108-162052\runtime.db)
-- 目标数据库: mysql 8.0+
-- 字符集: utf8mb4
-- 排序规则: utf8mb4_unicode_ci
-- =============================================

-- 创建数据库
CREATE DATABASE IF NOT EXISTS v6max
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE v6max;

-- =============================================
-- 表结构
-- =============================================

-- 表: admin
-- 行数: 5
CREATE TABLE IF NOT EXISTS admin (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  username TEXT NOT NULL,
  password TEXT NOT NULL,
  nickname TEXT,
  group_id BIGINT DEFAULT 1,
  status BIGINT DEFAULT 1,
  last_login TEXT,
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: admin_audit_log
-- 行数: 1222
CREATE TABLE IF NOT EXISTS admin_audit_log (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  admin_id BIGINT,
  admin_username TEXT,
  action TEXT NOT NULL,
  resource TEXT,
  resource_id TEXT,
  details TEXT,
  ip TEXT,
  user_agent TEXT,
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: admin_log
-- 行数: 2
CREATE TABLE IF NOT EXISTS admin_log (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  admin_id BIGINT,
  action TEXT,
  url TEXT,
  ip TEXT,
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: advert
-- 行数: 5
CREATE TABLE IF NOT EXISTS advert (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  position TEXT NOT NULL,
  image TEXT,
  link TEXT,
  sort BIGINT DEFAULT 0,
  status BIGINT DEFAULT 1,
  start_at TEXT,
  end_at TEXT,
  name TEXT,
  name_en TEXT,
  name_es TEXT,
  cover TEXT,
  text_config TEXT,
  text_config_en TEXT,
  text_config_es TEXT,
  link_url TEXT,
  link_url_type BIGINT,
  type BIGINT,
  news_id BIGINT DEFAULT 0,
  a_type BIGINT DEFAULT 0,
  z_id BIGINT DEFAULT 0,
  created_at TEXT,
  updated_at TEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: agreement
-- 行数: 3
CREATE TABLE IF NOT EXISTS agreement (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  type TEXT NOT NULL,
  title TEXT,
  content TEXT,
  updated_at TEXT DEFAULT datetime('now'),
  keyword TEXT,
  title_en TEXT,
  title_es TEXT,
  content_en TEXT,
  content_es TEXT,
  sort BIGINT DEFAULT 0,
  status BIGINT DEFAULT 1,
  created_at TEXT,
  name TEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: app_version
-- 行数: 0
CREATE TABLE IF NOT EXISTS app_version (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  platform TEXT NOT NULL,
  version TEXT NOT NULL,
  download_url TEXT,
  is_force BIGINT DEFAULT 0,
  change_log TEXT,
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: auth_group
-- 行数: 4
CREATE TABLE IF NOT EXISTS auth_group (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name TEXT NOT NULL,
  rules TEXT,
  status BIGINT DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: blind_box
-- 行数: 54
CREATE TABLE IF NOT EXISTS blind_box (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name TEXT NOT NULL,
  cover_image TEXT,
  desc_text TEXT,
  box_type TEXT DEFAULT 'normal',
  price DECIMAL(15,2) NOT NULL,
  original_price DECIMAL(15,2),
  odds_group_id BIGINT,
  buy_plan_id BIGINT,
  stock BIGINT DEFAULT -1,
  sales_count BIGINT DEFAULT 0,
  status BIGINT DEFAULT 1,
  sort BIGINT DEFAULT 0,
  is_hot BIGINT DEFAULT 0,
  is_new BIGINT DEFAULT 0,
  extra_config TEXT,
  created_at TEXT DEFAULT datetime('now'),
  updated_at TEXT DEFAULT datetime('now'),
  title_en TEXT,
  title_es TEXT,
  footer_image TEXT,
  label TEXT,
  label_en TEXT,
  label_es TEXT,
  integral_price DECIMAL(15,2) DEFAULT 0,
  integral2_dikou_rmb DECIMAL(15,2) DEFAULT 0,
  value_range TEXT,
  buy_data TEXT,
  buy_plan TEXT,
  freight_merge BIGINT DEFAULT 0,
  lottery_rules TEXT,
  info TEXT,
  info_en TEXT,
  info_es TEXT,
  xiaoliang BIGINT DEFAULT 0,
  baodi BIGINT DEFAULT 0,
  baodi_data TEXT,
  a_type BIGINT DEFAULT 1,
  pk_integer TEXT,
  queue_mode BIGINT DEFAULT 1,
  open_animation TEXT,
  match_accumulate_enabled BIGINT DEFAULT 0,
  match_accumulate_threshold BIGINT DEFAULT 0,
  match_accumulate_min BIGINT DEFAULT 0,
  match_accumulate_max BIGINT DEFAULT 0,
  lock_enabled BIGINT DEFAULT 0,
  lock_duration BIGINT DEFAULT 0,
  lock_trigger_percent BIGINT DEFAULT 0,
  tower_play_mode BIGINT DEFAULT 1,
  total_box_count BIGINT DEFAULT 0,
  is_new_user_discount BIGINT DEFAULT 0,
  lord_reward BIGINT DEFAULT 0,
  last_goods_id BIGINT DEFAULT 0,
  create_time TEXT,
  update_time TEXT,
  title TEXT,
  image TEXT,
  type BIGINT DEFAULT 7
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: blind_box_buy
-- 行数: 3
CREATE TABLE IF NOT EXISTS blind_box_buy (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  box_id BIGINT,
  name TEXT,
  price DECIMAL(15,2) DEFAULT 0,
  quantity BIGINT DEFAULT 1,
  status BIGINT DEFAULT 1,
  sort BIGINT DEFAULT 0,
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: blind_box_goods
-- 行数: 518
CREATE TABLE IF NOT EXISTS blind_box_goods (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  box_id BIGINT NOT NULL,
  goods_name TEXT NOT NULL,
  goods_image TEXT,
  goods_level TEXT,
  rate DECIMAL(15,2) NOT NULL,
  demo_rate DECIMAL(15,2) DEFAULT 0,
  star_rate DECIMAL(15,2) DEFAULT 0,
  stock BIGINT DEFAULT -1,
  prize_value DECIMAL(15,2) DEFAULT 0,
  sort BIGINT DEFAULT 0,
  is_guarantee BIGINT DEFAULT 0,
  status BIGINT DEFAULT 1,
  created_at TEXT DEFAULT datetime('now'),
  name_en TEXT,
  name_es TEXT,
  image TEXT,
  odds_group_id BIGINT DEFAULT 0,
  value DECIMAL(15,2) DEFAULT 0,
  level TEXT,
  probability DECIMAL(15,2) DEFAULT 0,
  probability_version_id BIGINT DEFAULT 0,
  quantity BIGINT DEFAULT 0,
  sold BIGINT DEFAULT 0,
  is_lucky BIGINT DEFAULT 0,
  is_guaranteed BIGINT DEFAULT 0,
  animation_type TEXT,
  create_time TEXT,
  update_time TEXT,
  lottery_bg TEXT,
  image_bg TEXT,
  odds_title_text TEXT,
  odds_sort_text TEXT,
  row_type TEXT,
  odds_id BIGINT,
  is_lord_certificate BIGINT DEFAULT 0,
  tower_effect BIGINT DEFAULT 0,
  odds_lottery_bg_text TEXT,
  blind_box_text TEXT,
  status_text TEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: blind_box_lord_record
-- 行数: 2
CREATE TABLE IF NOT EXISTS blind_box_lord_record (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  box_id BIGINT,
  member_id BIGINT,
  prize_id BIGINT,
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: blind_box_match_guarantee_goods
-- 行数: 3
CREATE TABLE IF NOT EXISTS blind_box_match_guarantee_goods (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name TEXT,
  rate DECIMAL(15,2) DEFAULT 0,
  status BIGINT DEFAULT 1,
  sort BIGINT DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: blind_box_match_probability
-- 行数: 2
CREATE TABLE IF NOT EXISTS blind_box_match_probability (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name TEXT,
  rate DECIMAL(15,2) DEFAULT 0,
  status BIGINT DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: blind_box_match_win_record
-- 行数: 2
CREATE TABLE IF NOT EXISTS blind_box_match_win_record (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT,
  match_id BIGINT,
  prize_name TEXT,
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: blind_box_order
-- 行数: 3353
CREATE TABLE IF NOT EXISTS blind_box_order (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_no TEXT NOT NULL,
  member_id BIGINT NOT NULL,
  box_id BIGINT NOT NULL,
  buy_count BIGINT DEFAULT 1,
  unit_price DECIMAL(15,2) NOT NULL,
  total_price DECIMAL(15,2) NOT NULL,
  pay_type TEXT,
  coupon_id BIGINT,
  coupon_discount DECIMAL(15,2) DEFAULT 0,
  status BIGINT DEFAULT 0,
  version_id BIGINT,
  request_id TEXT,
  created_at TEXT DEFAULT datetime('now'),
  paid_at TEXT,
  drawn_at TEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: buy_plan
-- 行数: 0
CREATE TABLE IF NOT EXISTS buy_plan (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  box_id BIGINT,
  name TEXT,
  count BIGINT NOT NULL,
  price DECIMAL(15,2) NOT NULL,
  discount DECIMAL(15,2) DEFAULT 1.0,
  sort BIGINT DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: card
-- 行数: 3
CREATE TABLE IF NOT EXISTS card (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT,
  value DECIMAL(15,2),
  valid_days BIGINT DEFAULT 7,
  icon TEXT,
  sort BIGINT DEFAULT 0,
  status BIGINT DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: cdkey
-- 行数: 3
CREATE TABLE IF NOT EXISTS cdkey (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code TEXT NOT NULL,
  reward_type TEXT,
  reward_val DECIMAL(15,2),
  total BIGINT DEFAULT 1,
  used BIGINT DEFAULT 0,
  start_at TEXT,
  end_at TEXT,
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: complaint
-- 行数: 3
CREATE TABLE IF NOT EXISTS complaint (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  member_id BIGINT NOT NULL,
  order_no TEXT,
  type TEXT,
  content TEXT,
  images TEXT,
  status BIGINT DEFAULT 0,
  reply TEXT,
  created_at TEXT DEFAULT datetime('now'),
  updated_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: complaint_reason
-- 行数: 4
CREATE TABLE IF NOT EXISTS complaint_reason (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_category BIGINT DEFAULT 1,
  reason_text TEXT NOT NULL,
  reason_text_en TEXT,
  reason_text_es TEXT,
  sort BIGINT DEFAULT 0,
  status BIGINT DEFAULT 1,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: compliance_region
-- 行数: 5
CREATE TABLE IF NOT EXISTS compliance_region (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  region_code TEXT NOT NULL,
  region_name TEXT,
  policy TEXT,
  status BIGINT DEFAULT 1,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: config_admin_safe
-- 行数: 3
CREATE TABLE IF NOT EXISTS config_admin_safe (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  key TEXT NOT NULL,
  value TEXT,
  group_name TEXT,
  label TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: config_base
-- 行数: 5
CREATE TABLE IF NOT EXISTS config_base (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  key TEXT NOT NULL,
  value TEXT,
  group_name TEXT,
  label TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: config_canshu
-- 行数: 3
CREATE TABLE IF NOT EXISTS config_canshu (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  key TEXT NOT NULL,
  value TEXT,
  group_name TEXT,
  label TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: config_email
-- 行数: 4
CREATE TABLE IF NOT EXISTS config_email (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  key TEXT NOT NULL,
  value TEXT,
  group_name TEXT,
  label TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: config_fenxiao
-- 行数: 4
CREATE TABLE IF NOT EXISTS config_fenxiao (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  key TEXT NOT NULL,
  value TEXT,
  group_name TEXT,
  label TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: config_freight
-- 行数: 5
CREATE TABLE IF NOT EXISTS config_freight (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  region TEXT,
  price DECIMAL(15,2) DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: config_maintenance
-- 行数: 1
CREATE TABLE IF NOT EXISTS config_maintenance (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  enabled BIGINT DEFAULT 0,
  message TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: config_overseas
-- 行数: 0
CREATE TABLE IF NOT EXISTS config_overseas (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  key TEXT NOT NULL,
  value TEXT,
  group_name TEXT,
  label TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: config_qiandao
-- 行数: 7
CREATE TABLE IF NOT EXISTS config_qiandao (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  day BIGINT,
  reward DECIMAL(15,2) DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: config_recharge
-- 行数: 4
CREATE TABLE IF NOT EXISTS config_recharge (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name TEXT,
  amount DECIMAL(15,2) DEFAULT 0,
  bonus DECIMAL(15,2) DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: config_short_link
-- 行数: 2
CREATE TABLE IF NOT EXISTS config_short_link (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  key TEXT NOT NULL,
  value TEXT,
  group_name TEXT,
  label TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: config_transfer
-- 行数: 3
CREATE TABLE IF NOT EXISTS config_transfer (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  key TEXT NOT NULL,
  value TEXT,
  group_name TEXT,
  label TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: config_upload
-- 行数: 3
CREATE TABLE IF NOT EXISTS config_upload (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  key TEXT NOT NULL,
  value TEXT,
  group_name TEXT,
  label TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: config_website
-- 行数: 0
CREATE TABLE IF NOT EXISTS config_website (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  key TEXT NOT NULL,
  value TEXT,
  group_name TEXT,
  label TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: consumption_level
-- 行数: 4
CREATE TABLE IF NOT EXISTS consumption_level (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name TEXT,
  threshold DECIMAL(15,2) DEFAULT 0,
  rebate DECIMAL(15,2) DEFAULT 0,
  status BIGINT DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: cooperation
-- 行数: 0
CREATE TABLE IF NOT EXISTS cooperation (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name TEXT,
  mobile TEXT,
  email TEXT,
  content TEXT,
  status BIGINT DEFAULT 0,
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: cooperation_apply
-- 行数: 3
CREATE TABLE IF NOT EXISTS cooperation_apply (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  applicant TEXT,
  type TEXT,
  status BIGINT DEFAULT 0,
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: country_currency
-- 行数: 4
CREATE TABLE IF NOT EXISTS country_currency (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  country_code TEXT NOT NULL,
  country_name TEXT NOT NULL,
  currency_id BIGINT,
  status BIGINT DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: coupon
-- 行数: 3
CREATE TABLE IF NOT EXISTS coupon (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name TEXT,
  type TEXT,
  amount DECIMAL(15,2) DEFAULT 0,
  status BIGINT DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: coupon_integral
-- 行数: 3
CREATE TABLE IF NOT EXISTS coupon_integral (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name TEXT,
  points BIGINT DEFAULT 0,
  status BIGINT DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: coupon_shop
-- 行数: 3
CREATE TABLE IF NOT EXISTS coupon_shop (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name TEXT,
  amount DECIMAL(15,2) DEFAULT 0,
  threshold DECIMAL(15,2) DEFAULT 0,
  status BIGINT DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: coupon_template
-- 行数: 3
CREATE TABLE IF NOT EXISTS coupon_template (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT DEFAULT 'amount',
  value DECIMAL(15,2) NOT NULL,
  min_amount DECIMAL(15,2) DEFAULT 0,
  scope TEXT DEFAULT 'all',
  total BIGINT DEFAULT 0,
  per_limit BIGINT DEFAULT 1,
  valid_days BIGINT DEFAULT 30,
  start_at TEXT,
  end_at TEXT,
  status BIGINT DEFAULT 1,
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: currency
-- 行数: 3
CREATE TABLE IF NOT EXISTS currency (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  symbol TEXT,
  status BIGINT DEFAULT 1,
  sort BIGINT DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: currency_rate
-- 行数: 0
CREATE TABLE IF NOT EXISTS currency_rate (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  from_code TEXT NOT NULL,
  to_code TEXT NOT NULL,
  rate DECIMAL(15,2) NOT NULL,
  updated_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: ddp_guarantee_goods
-- 行数: 0
CREATE TABLE IF NOT EXISTS ddp_guarantee_goods (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  goods_name TEXT NOT NULL,
  goods_image TEXT,
  sort BIGINT DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: ddp_probability
-- 行数: 0
CREATE TABLE IF NOT EXISTS ddp_probability (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  box_id BIGINT,
  win_rate DECIMAL(15,2) NOT NULL,
  status BIGINT DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: ddp_record
-- 行数: 0
CREATE TABLE IF NOT EXISTS ddp_record (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  member_id BIGINT NOT NULL,
  box_id BIGINT NOT NULL,
  is_win BIGINT DEFAULT 0,
  prize_id BIGINT,
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: draw_audit
-- 行数: 12
CREATE TABLE IF NOT EXISTS draw_audit (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  box_id BIGINT,
  user_id BIGINT,
  prize_name TEXT,
  rate DECIMAL(15,2) DEFAULT 0,
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: exchange_rate
-- 行数: 4
CREATE TABLE IF NOT EXISTS exchange_rate (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  from_currency TEXT,
  to_currency TEXT,
  rate DECIMAL(15,2) DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: front_button
-- 行数: 131
CREATE TABLE IF NOT EXISTS front_button (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  key TEXT NOT NULL,
  label TEXT,
  icon TEXT,
  link TEXT,
  sort BIGINT DEFAULT 0,
  status BIGINT DEFAULT 1,
  scene TEXT,
  code TEXT,
  title_en TEXT,
  title_es TEXT,
  image TEXT,
  action_type TEXT,
  action_value TEXT,
  module_key TEXT,
  style TEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: goods
-- 行数: 13
CREATE TABLE IF NOT EXISTS goods (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  category_id BIGINT,
  name TEXT NOT NULL,
  cover TEXT,
  images TEXT,
  price DECIMAL(15,2) NOT NULL,
  original_price DECIMAL(15,2),
  stock BIGINT DEFAULT 0,
  sales BIGINT DEFAULT 0,
  desc_text TEXT,
  status BIGINT DEFAULT 1,
  sort BIGINT DEFAULT 0,
  created_at TEXT DEFAULT datetime('now'),
  name_en TEXT,
  name_es TEXT,
  cover_image TEXT,
  integral_price DECIMAL(15,2) DEFAULT 0,
  sales_count BIGINT DEFAULT 0,
  remark TEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: goods_category
-- 行数: 8
CREATE TABLE IF NOT EXISTS goods_category (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name TEXT NOT NULL,
  icon TEXT,
  sort BIGINT DEFAULT 0,
  status BIGINT DEFAULT 1,
  parent_id BIGINT DEFAULT 0,
  name_en TEXT,
  name_es TEXT,
  remark TEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: goods_menu
-- 行数: 4
CREATE TABLE IF NOT EXISTS goods_menu (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name TEXT,
  parent_id BIGINT DEFAULT 0,
  status BIGINT DEFAULT 1,
  sort BIGINT DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: goods_order
-- 行数: 5
CREATE TABLE IF NOT EXISTS goods_order (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_no TEXT NOT NULL,
  member_id BIGINT NOT NULL,
  goods_id BIGINT NOT NULL,
  qty BIGINT DEFAULT 1,
  price DECIMAL(15,2) NOT NULL,
  total DECIMAL(15,2) NOT NULL,
  address_id BIGINT,
  status BIGINT DEFAULT 0,
  tracking_no TEXT,
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: idempotency_log
-- 行数: 6332
CREATE TABLE IF NOT EXISTS idempotency_log (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  member_id BIGINT NOT NULL,
  action TEXT NOT NULL,
  request_id TEXT NOT NULL,
  body_hash TEXT NOT NULL,
  result_json TEXT,
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: integral_goods
-- 行数: 0
CREATE TABLE IF NOT EXISTS integral_goods (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  category_id BIGINT,
  name TEXT NOT NULL,
  cover TEXT,
  integral_price BIGINT NOT NULL,
  stock BIGINT DEFAULT 0,
  sort BIGINT DEFAULT 0,
  status BIGINT DEFAULT 1,
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: integral_goods_category
-- 行数: 0
CREATE TABLE IF NOT EXISTS integral_goods_category (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name TEXT NOT NULL,
  sort BIGINT DEFAULT 0,
  status BIGINT DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: integral_points_goods
-- 行数: 3
CREATE TABLE IF NOT EXISTS integral_points_goods (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name TEXT,
  points BIGINT DEFAULT 0,
  stock BIGINT DEFAULT 0,
  status BIGINT DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: integral_points_goods_category
-- 行数: 3
CREATE TABLE IF NOT EXISTS integral_points_goods_category (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name TEXT,
  status BIGINT DEFAULT 1,
  sort BIGINT DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: lord_record
-- 行数: 0
CREATE TABLE IF NOT EXISTS lord_record (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  box_id BIGINT,
  member_id BIGINT NOT NULL,
  prize_id BIGINT,
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: member
-- 行数: 7
CREATE TABLE IF NOT EXISTS member (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  mobile TEXT,
  email TEXT,
  username TEXT,
  password TEXT NOT NULL,
  nickname TEXT,
  avatar TEXT,
  gender BIGINT DEFAULT 0,
  level_id BIGINT DEFAULT 1,
  star_level BIGINT DEFAULT 0,
  balance DECIMAL(15,2) DEFAULT 0,
  freeze_balance DECIMAL(15,2) DEFAULT 0,
  integral BIGINT DEFAULT 0,
  commission_income DECIMAL(15,2) DEFAULT 0,
  invite_code TEXT,
  inviter_id BIGINT,
  status BIGINT DEFAULT 1,
  is_demo BIGINT DEFAULT 0,
  register_ip TEXT,
  last_login_ip TEXT,
  last_login_at TEXT,
  created_at TEXT DEFAULT datetime('now'),
  updated_at TEXT DEFAULT datetime('now'),
  country_code TEXT,
  currency_code TEXT,
  last_login_time TEXT,
  is_new_user BIGINT DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: member_address
-- 行数: 6
CREATE TABLE IF NOT EXISTS member_address (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  member_id BIGINT NOT NULL,
  consignee TEXT NOT NULL,
  mobile TEXT NOT NULL,
  country TEXT,
  province TEXT,
  city TEXT,
  district TEXT,
  detail TEXT NOT NULL,
  postcode TEXT,
  is_default BIGINT DEFAULT 0,
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: member_bank
-- 行数: 2
CREATE TABLE IF NOT EXISTS member_bank (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  member_id BIGINT NOT NULL,
  bank_name TEXT,
  account_name TEXT,
  account_no TEXT,
  bank_code TEXT,
  country TEXT,
  is_default BIGINT DEFAULT 0,
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: member_card
-- 行数: 2
CREATE TABLE IF NOT EXISTS member_card (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  member_id BIGINT NOT NULL,
  card_id BIGINT NOT NULL,
  status BIGINT DEFAULT 0,
  used_at TEXT,
  expired_at TEXT,
  obtained_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: member_consumption_level
-- 行数: 0
CREATE TABLE IF NOT EXISTS member_consumption_level (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name TEXT NOT NULL,
  min_amount DECIMAL(15,2) DEFAULT 0,
  icon TEXT,
  privilege TEXT,
  sort BIGINT DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: member_coupon
-- 行数: 6
CREATE TABLE IF NOT EXISTS member_coupon (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  member_id BIGINT NOT NULL,
  template_id BIGINT NOT NULL,
  status BIGINT DEFAULT 0,
  used_at TEXT,
  expired_at TEXT,
  obtained_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: member_level
-- 行数: 4
CREATE TABLE IF NOT EXISTS member_level (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name TEXT NOT NULL,
  min_consume DECIMAL(15,2) DEFAULT 0,
  max_consume DECIMAL(15,2) DEFAULT 0,
  discount DECIMAL(15,2) DEFAULT 1.0,
  icon TEXT,
  sort BIGINT DEFAULT 0,
  created_at TEXT DEFAULT datetime('now'),
  status BIGINT DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: member_qiandao_log
-- 行数: 1
CREATE TABLE IF NOT EXISTS member_qiandao_log (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  member_id BIGINT NOT NULL,
  sign_date TEXT NOT NULL,
  reward_type TEXT,
  reward_val DECIMAL(15,2),
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: member_tag
-- 行数: 4
CREATE TABLE IF NOT EXISTS member_tag (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name TEXT NOT NULL,
  color TEXT,
  sort BIGINT DEFAULT 0,
  status BIGINT DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: member_tag_rel
-- 行数: 0
CREATE TABLE IF NOT EXISTS member_tag_rel (
  member_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY NOT NULL,
  tag_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: money_log
-- 行数: 3363
CREATE TABLE IF NOT EXISTS money_log (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  member_id BIGINT NOT NULL,
  type TEXT NOT NULL,
  amount DECIMAL(15,2) NOT NULL,
  before_bal DECIMAL(15,2),
  after_bal DECIMAL(15,2),
  remark TEXT,
  ref_no TEXT,
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: newer_present
-- 行数: 3
CREATE TABLE IF NOT EXISTS newer_present (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name TEXT,
  reward DECIMAL(15,2) DEFAULT 0,
  status BIGINT DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: news
-- 行数: 3
CREATE TABLE IF NOT EXISTS news (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  category_id BIGINT,
  title TEXT NOT NULL,
  cover TEXT,
  content TEXT,
  status BIGINT DEFAULT 1,
  sort BIGINT DEFAULT 0,
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: news_category
-- 行数: 3
CREATE TABLE IF NOT EXISTS news_category (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name TEXT NOT NULL,
  sort BIGINT DEFAULT 0,
  status BIGINT DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: notice
-- 行数: 3
CREATE TABLE IF NOT EXISTS notice (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title TEXT NOT NULL,
  content TEXT,
  type TEXT DEFAULT 'system',
  member_id BIGINT DEFAULT 0,
  is_read BIGINT DEFAULT 0,
  created_at TEXT DEFAULT datetime('now'),
  status BIGINT DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: odds_group
-- 行数: 12
CREATE TABLE IF NOT EXISTS odds_group (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name TEXT NOT NULL,
  desc_text TEXT,
  status BIGINT DEFAULT 1,
  created_at TEXT DEFAULT datetime('now'),
  odds_group_name TEXT,
  box_id BIGINT DEFAULT 0,
  version TEXT,
  remark TEXT,
  update_time TEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: odds_item
-- 行数: 76
CREATE TABLE IF NOT EXISTS odds_item (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  group_id BIGINT NOT NULL,
  title TEXT NOT NULL,
  title_en TEXT,
  title_es TEXT,
  rate DECIMAL(15,2) NOT NULL DEFAULT 0,
  demo_rate DECIMAL(15,2) DEFAULT 0,
  star_rate DECIMAL(15,2) DEFAULT 0,
  active_rate DECIMAL(15,2) DEFAULT 0,
  rate_field TEXT,
  sort BIGINT DEFAULT 0,
  image TEXT,
  image_bg TEXT,
  lottery_bg TEXT,
  status BIGINT DEFAULT 1,
  update_time BIGINT,
  created_at TEXT DEFAULT datetime('now'),
  box_id BIGINT,
  odds_id BIGINT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: payment_chargeback_log
-- 行数: 1
CREATE TABLE IF NOT EXISTS payment_chargeback_log (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_no TEXT,
  reason TEXT,
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: payment_event
-- 行数: 0
CREATE TABLE IF NOT EXISTS payment_event (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payment_no TEXT,
  member_id BIGINT,
  payload TEXT,
  processed BIGINT DEFAULT 0,
  processed_at TEXT,
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: payment_idempotency
-- 行数: 0
CREATE TABLE IF NOT EXISTS payment_idempotency (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  request_key TEXT NOT NULL,
  member_id BIGINT NOT NULL,
  payment_no TEXT,
  request_hash TEXT NOT NULL,
  response_data TEXT,
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: payment_log
-- 行数: 2
CREATE TABLE IF NOT EXISTS payment_log (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  payment_no TEXT NOT NULL,
  member_id BIGINT NOT NULL,
  order_no TEXT,
  amount DECIMAL(15,2) NOT NULL,
  amount_cents BIGINT NOT NULL,
  payment_method TEXT NOT NULL,
  payment_status TEXT NOT NULL DEFAULT 'pending',
  third_party_no TEXT,
  third_party_response TEXT,
  signed_at TEXT,
  verified_at TEXT,
  created_at TEXT DEFAULT datetime('now'),
  updated_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: payment_refund
-- 行数: 0
CREATE TABLE IF NOT EXISTS payment_refund (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  refund_no TEXT NOT NULL,
  payment_no TEXT NOT NULL,
  member_id BIGINT NOT NULL,
  order_no TEXT,
  refund_amount DECIMAL(15,2) NOT NULL,
  refund_amount_cents BIGINT NOT NULL,
  refund_reason TEXT,
  refund_status TEXT NOT NULL DEFAULT 'pending',
  third_party_no TEXT,
  third_party_response TEXT,
  created_at TEXT DEFAULT datetime('now'),
  updated_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: payment_risk_log
-- 行数: 2
CREATE TABLE IF NOT EXISTS payment_risk_log (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_no TEXT,
  risk_type TEXT,
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: popularize_log
-- 行数: 3
CREATE TABLE IF NOT EXISTS popularize_log (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  inviter_id BIGINT NOT NULL,
  invitee_id BIGINT NOT NULL,
  earn_amount DECIMAL(15,2) DEFAULT 0,
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: prize_give_log
-- 行数: 1
CREATE TABLE IF NOT EXISTS prize_give_log (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  from_uid BIGINT NOT NULL,
  to_uid BIGINT NOT NULL,
  prize_id BIGINT NOT NULL,
  note TEXT,
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: prize_record
-- 行数: 3112
CREATE TABLE IF NOT EXISTS prize_record (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_no TEXT NOT NULL,
  member_id BIGINT NOT NULL,
  box_id BIGINT NOT NULL,
  goods_id BIGINT NOT NULL,
  goods_name TEXT,
  goods_image TEXT,
  goods_level TEXT,
  prize_value DECIMAL(15,2) DEFAULT 0,
  status BIGINT DEFAULT 0,
  exchange_integral BIGINT DEFAULT 0,
  from_give_id BIGINT DEFAULT 0,
  version_id BIGINT,
  created_at TEXT DEFAULT datetime('now'),
  updated_at TEXT DEFAULT datetime('now'),
  odds_id BIGINT,
  odds_group_id BIGINT,
  snapshot_hash TEXT,
  rate_at_draw DECIMAL(15,2),
  in_safe_box BIGINT DEFAULT 0,
  address_id BIGINT DEFAULT 0,
  goods_source_type BIGINT DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: probability_version
-- 行数: 21
CREATE TABLE IF NOT EXISTS probability_version (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  odds_group_id BIGINT NOT NULL,
  version_code TEXT NOT NULL,
  snapshot_hash TEXT,
  snapshot_data TEXT,
  rate_sum DECIMAL(15,2) DEFAULT 100,
  is_active BIGINT DEFAULT 0,
  created_at TEXT DEFAULT datetime('now'),
  box_id BIGINT DEFAULT 0,
  version TEXT,
  name TEXT,
  operator TEXT,
  effective_time TEXT,
  remark TEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: qiandao_log
-- 行数: 3
CREATE TABLE IF NOT EXISTS qiandao_log (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT,
  day BIGINT,
  reward DECIMAL(15,2) DEFAULT 0,
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: rank_info
-- 行数: 3
CREATE TABLE IF NOT EXISTS rank_info (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT,
  rank BIGINT,
  value DECIMAL(15,2) DEFAULT 0,
  date TEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: rank_prize_log
-- 行数: 3
CREATE TABLE IF NOT EXISTS rank_prize_log (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  member_id BIGINT NOT NULL,
  prize_type TEXT,
  prize_val DECIMAL(15,2),
  rank_date TEXT,
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: recharge_order
-- 行数: 3
CREATE TABLE IF NOT EXISTS recharge_order (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_no TEXT NOT NULL,
  member_id BIGINT NOT NULL,
  amount DECIMAL(15,2) NOT NULL,
  currency TEXT DEFAULT 'USD',
  pay_channel TEXT,
  pay_status BIGINT DEFAULT 0,
  pay_at TEXT,
  extra TEXT,
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: red_packet
-- 行数: 2
CREATE TABLE IF NOT EXISTS red_packet (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code TEXT NOT NULL,
  amount DECIMAL(15,2) NOT NULL,
  total BIGINT DEFAULT 1,
  per_amount DECIMAL(15,2),
  used BIGINT DEFAULT 0,
  start_at TEXT,
  end_at TEXT,
  created_at TEXT DEFAULT datetime('now'),
  status BIGINT DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: risk_alert
-- 行数: 3
CREATE TABLE IF NOT EXISTS risk_alert (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  type TEXT NOT NULL,
  level TEXT DEFAULT 'warning',
  member_id BIGINT,
  content TEXT,
  is_read BIGINT DEFAULT 0,
  created_at TEXT DEFAULT datetime('now'),
  status BIGINT DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: risk_settings
-- 行数: 3
CREATE TABLE IF NOT EXISTS risk_settings (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  key TEXT,
  value TEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: security_log
-- 行数: 0
CREATE TABLE IF NOT EXISTS security_log (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  type TEXT,
  member_id BIGINT,
  ip TEXT,
  content TEXT,
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: security_protect_log
-- 行数: 2
CREATE TABLE IF NOT EXISTS security_protect_log (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT,
  type TEXT,
  reason TEXT,
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: security_protect_settings
-- 行数: 0
CREATE TABLE IF NOT EXISTS security_protect_settings (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  key TEXT,
  value TEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: short_link
-- 行数: 3
CREATE TABLE IF NOT EXISTS short_link (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code TEXT NOT NULL,
  target_url TEXT NOT NULL,
  click_count BIGINT DEFAULT 0,
  created_at TEXT DEFAULT datetime('now'),
  status BIGINT DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: sys_config
-- 行数: 219
CREATE TABLE IF NOT EXISTS sys_config (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  key TEXT NOT NULL,
  value TEXT,
  group_name TEXT DEFAULT 'general',
  label TEXT,
  updated_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: sys_reward
-- 行数: 3
CREATE TABLE IF NOT EXISTS sys_reward (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT,
  config TEXT,
  status BIGINT DEFAULT 1,
  start_at TEXT,
  end_at TEXT,
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: system_bank
-- 行数: 4
CREATE TABLE IF NOT EXISTS system_bank (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name TEXT,
  code TEXT,
  status BIGINT DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: task
-- 行数: 3
CREATE TABLE IF NOT EXISTS task (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT,
  reward_type TEXT,
  reward_val DECIMAL(15,2),
  action TEXT,
  target_val BIGINT DEFAULT 1,
  sort BIGINT DEFAULT 0,
  status BIGINT DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: tower_level
-- 行数: 9
CREATE TABLE IF NOT EXISTS tower_level (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  box_id BIGINT,
  level_no BIGINT NOT NULL,
  reward_type TEXT,
  reward_id BIGINT,
  reward_qty BIGINT DEFAULT 1,
  created_at TEXT DEFAULT datetime('now'),
  blind_box_id BIGINT,
  prob_up DECIMAL(15,2) DEFAULT 0,
  prob_same DECIMAL(15,2) DEFAULT 0,
  prob_down DECIMAL(15,2) DEFAULT 0,
  desc_text TEXT,
  desc_en TEXT,
  desc_es TEXT,
  consecutive_up_bonus BIGINT DEFAULT 0,
  consecutive_up_threshold BIGINT DEFAULT 0,
  drop_safety_enabled BIGINT DEFAULT 0,
  drop_safety_count BIGINT DEFAULT 0,
  hidden_prize_goods_id BIGINT DEFAULT 0,
  hidden_prize_label TEXT,
  hidden_prize_label_en TEXT,
  hidden_prize_label_es TEXT,
  name TEXT,
  cover_image TEXT,
  updated_at TEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: tower_levels
-- 行数: 5
CREATE TABLE IF NOT EXISTS tower_levels (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  level BIGINT,
  name TEXT,
  pass_rate DECIMAL(15,2) DEFAULT 0,
  reward TEXT,
  status BIGINT DEFAULT 1,
  sort BIGINT DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: upload_file
-- 行数: 1
CREATE TABLE IF NOT EXISTS upload_file (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  filename TEXT NOT NULL,
  filepath TEXT NOT NULL,
  mime TEXT,
  size BIGINT,
  uploader_id BIGINT,
  upload_type TEXT DEFAULT 'admin',
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: upload_files
-- 行数: 3
CREATE TABLE IF NOT EXISTS upload_files (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name TEXT,
  path TEXT,
  size BIGINT DEFAULT 0,
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: version_manager
-- 行数: 3
CREATE TABLE IF NOT EXISTS version_manager (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  version TEXT,
  changelog TEXT,
  force BIGINT DEFAULT 0,
  status BIGINT DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: version_migration_log
-- 行数: 6
CREATE TABLE IF NOT EXISTS version_migration_log (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  original_version_id BIGINT NOT NULL,
  new_version_id BIGINT NOT NULL,
  box_id BIGINT NOT NULL,
  old_version BIGINT NOT NULL,
  new_version BIGINT NOT NULL,
  snapshot_hash TEXT NOT NULL,
  migrated_at TEXT DEFAULT datetime('now'),
  remark TEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: welfare_pool
-- 行数: 3
CREATE TABLE IF NOT EXISTS welfare_pool (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name TEXT NOT NULL,
  threshold DECIMAL(15,2) DEFAULT 0,
  current_val DECIMAL(15,2) DEFAULT 0,
  status BIGINT DEFAULT 1,
  pool_name TEXT,
  pool_name_en TEXT,
  pool_name_es TEXT,
  cover TEXT,
  image TEXT,
  box_id BIGINT,
  daily_consumption DECIMAL(15,2) DEFAULT 0,
  desc_text TEXT,
  desc_en TEXT,
  desc_es TEXT,
  created_at TEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: welfare_room
-- 行数: 2
CREATE TABLE IF NOT EXISTS welfare_room (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT DEFAULT 'public',
  password TEXT,
  max_members BIGINT DEFAULT 10,
  status BIGINT DEFAULT 1,
  created_by BIGINT,
  created_at TEXT DEFAULT datetime('now')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: welfare_room_goods
-- 行数: 3
CREATE TABLE IF NOT EXISTS welfare_room_goods (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  room_id BIGINT,
  goods_id BIGINT,
  qty BIGINT DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 表: withdrawal
-- 行数: 8
CREATE TABLE IF NOT EXISTS withdrawal (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  member_id BIGINT NOT NULL,
  amount DECIMAL(15,2) NOT NULL,
  money_type TEXT DEFAULT 'commission',
  status BIGINT DEFAULT 0,
  bank_id BIGINT,
  note TEXT,
  admin_note TEXT,
  applied_at TEXT DEFAULT datetime('now'),
  handled_at TEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =============================================
-- 索引
-- =============================================

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_admin_created_at ON admin(created_at);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_admin_status ON admin(status);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_admin_audit_log_created_at ON admin_audit_log(created_at);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_admin_log_created_at ON admin_log(created_at);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_advert_created_at ON advert(created_at);

-- 时间字段 updated_at 缺少索引，影响查询性能
CREATE INDEX idx_advert_updated_at ON advert(updated_at);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_advert_status ON advert(status);

-- 时间字段 updated_at 缺少索引，影响查询性能
CREATE INDEX idx_agreement_updated_at ON agreement(updated_at);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_agreement_created_at ON agreement(created_at);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_agreement_status ON agreement(status);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_app_version_created_at ON app_version(created_at);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_auth_group_status ON auth_group(status);

-- 外键字段 odds_group_id 缺少索引
CREATE INDEX idx_blind_box_odds_group_id ON blind_box(odds_group_id);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_blind_box_created_at ON blind_box(created_at);

-- 时间字段 updated_at 缺少索引，影响查询性能
CREATE INDEX idx_blind_box_updated_at ON blind_box(updated_at);

-- 时间字段 create_time 缺少索引，影响查询性能
CREATE INDEX idx_blind_box_create_time ON blind_box(create_time);

-- 时间字段 update_time 缺少索引，影响查询性能
CREATE INDEX idx_blind_box_update_time ON blind_box(update_time);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_blind_box_status ON blind_box(status);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_blind_box_buy_created_at ON blind_box_buy(created_at);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_blind_box_buy_status ON blind_box_buy(status);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_blind_box_goods_created_at ON blind_box_goods(created_at);

-- 时间字段 create_time 缺少索引，影响查询性能
CREATE INDEX idx_blind_box_goods_create_time ON blind_box_goods(create_time);

-- 时间字段 update_time 缺少索引，影响查询性能
CREATE INDEX idx_blind_box_goods_update_time ON blind_box_goods(update_time);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_blind_box_goods_status ON blind_box_goods(status);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_blind_box_lord_record_created_at ON blind_box_lord_record(created_at);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_blind_box_match_guarantee_goods_status ON blind_box_match_guarantee_goods(status);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_blind_box_match_probability_status ON blind_box_match_probability(status);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_blind_box_match_win_record_created_at ON blind_box_match_win_record(created_at);

-- 外键字段 box_id 缺少索引
CREATE INDEX idx_blind_box_order_box_id ON blind_box_order(box_id);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_blind_box_order_created_at ON blind_box_order(created_at);

-- 外键字段 box_id 缺少索引
CREATE INDEX idx_buy_plan_box_id ON buy_plan(box_id);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_card_status ON card(status);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_cdkey_created_at ON cdkey(created_at);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_complaint_created_at ON complaint(created_at);

-- 时间字段 updated_at 缺少索引，影响查询性能
CREATE INDEX idx_complaint_updated_at ON complaint(updated_at);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_complaint_status ON complaint(status);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_complaint_reason_created_at ON complaint_reason(created_at);

-- 时间字段 updated_at 缺少索引，影响查询性能
CREATE INDEX idx_complaint_reason_updated_at ON complaint_reason(updated_at);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_complaint_reason_status ON complaint_reason(status);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_compliance_region_created_at ON compliance_region(created_at);

-- 时间字段 updated_at 缺少索引，影响查询性能
CREATE INDEX idx_compliance_region_updated_at ON compliance_region(updated_at);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_compliance_region_status ON compliance_region(status);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_config_admin_safe_created_at ON config_admin_safe(created_at);

-- 时间字段 updated_at 缺少索引，影响查询性能
CREATE INDEX idx_config_admin_safe_updated_at ON config_admin_safe(updated_at);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_config_base_created_at ON config_base(created_at);

-- 时间字段 updated_at 缺少索引，影响查询性能
CREATE INDEX idx_config_base_updated_at ON config_base(updated_at);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_config_canshu_created_at ON config_canshu(created_at);

-- 时间字段 updated_at 缺少索引，影响查询性能
CREATE INDEX idx_config_canshu_updated_at ON config_canshu(updated_at);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_config_email_created_at ON config_email(created_at);

-- 时间字段 updated_at 缺少索引，影响查询性能
CREATE INDEX idx_config_email_updated_at ON config_email(updated_at);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_config_fenxiao_created_at ON config_fenxiao(created_at);

-- 时间字段 updated_at 缺少索引，影响查询性能
CREATE INDEX idx_config_fenxiao_updated_at ON config_fenxiao(updated_at);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_config_freight_created_at ON config_freight(created_at);

-- 时间字段 updated_at 缺少索引，影响查询性能
CREATE INDEX idx_config_freight_updated_at ON config_freight(updated_at);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_config_maintenance_created_at ON config_maintenance(created_at);

-- 时间字段 updated_at 缺少索引，影响查询性能
CREATE INDEX idx_config_maintenance_updated_at ON config_maintenance(updated_at);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_config_overseas_created_at ON config_overseas(created_at);

-- 时间字段 updated_at 缺少索引，影响查询性能
CREATE INDEX idx_config_overseas_updated_at ON config_overseas(updated_at);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_config_qiandao_created_at ON config_qiandao(created_at);

-- 时间字段 updated_at 缺少索引，影响查询性能
CREATE INDEX idx_config_qiandao_updated_at ON config_qiandao(updated_at);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_config_recharge_created_at ON config_recharge(created_at);

-- 时间字段 updated_at 缺少索引，影响查询性能
CREATE INDEX idx_config_recharge_updated_at ON config_recharge(updated_at);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_config_short_link_created_at ON config_short_link(created_at);

-- 时间字段 updated_at 缺少索引，影响查询性能
CREATE INDEX idx_config_short_link_updated_at ON config_short_link(updated_at);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_config_transfer_created_at ON config_transfer(created_at);

-- 时间字段 updated_at 缺少索引，影响查询性能
CREATE INDEX idx_config_transfer_updated_at ON config_transfer(updated_at);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_config_upload_created_at ON config_upload(created_at);

-- 时间字段 updated_at 缺少索引，影响查询性能
CREATE INDEX idx_config_upload_updated_at ON config_upload(updated_at);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_config_website_created_at ON config_website(created_at);

-- 时间字段 updated_at 缺少索引，影响查询性能
CREATE INDEX idx_config_website_updated_at ON config_website(updated_at);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_consumption_level_status ON consumption_level(status);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_cooperation_created_at ON cooperation(created_at);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_cooperation_status ON cooperation(status);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_cooperation_apply_created_at ON cooperation_apply(created_at);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_cooperation_apply_status ON cooperation_apply(status);

-- 外键字段 currency_id 缺少索引
CREATE INDEX idx_country_currency_currency_id ON country_currency(currency_id);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_country_currency_status ON country_currency(status);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_coupon_status ON coupon(status);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_coupon_integral_status ON coupon_integral(status);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_coupon_shop_status ON coupon_shop(status);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_coupon_template_created_at ON coupon_template(created_at);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_coupon_template_status ON coupon_template(status);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_currency_status ON currency(status);

-- 时间字段 updated_at 缺少索引，影响查询性能
CREATE INDEX idx_currency_rate_updated_at ON currency_rate(updated_at);

-- 外键字段 box_id 缺少索引
CREATE INDEX idx_ddp_probability_box_id ON ddp_probability(box_id);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_ddp_probability_status ON ddp_probability(status);

-- 外键字段 member_id 缺少索引
CREATE INDEX idx_ddp_record_member_id ON ddp_record(member_id);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_ddp_record_created_at ON ddp_record(created_at);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_draw_audit_created_at ON draw_audit(created_at);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_front_button_status ON front_button(status);

-- 外键字段 category_id 缺少索引
CREATE INDEX idx_goods_category_id ON goods(category_id);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_goods_created_at ON goods(created_at);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_goods_status ON goods(status);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_goods_category_status ON goods_category(status);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_goods_menu_status ON goods_menu(status);

-- 外键字段 member_id 缺少索引
CREATE INDEX idx_goods_order_member_id ON goods_order(member_id);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_goods_order_created_at ON goods_order(created_at);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_goods_order_status ON goods_order(status);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_idempotency_log_created_at ON idempotency_log(created_at);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_integral_goods_created_at ON integral_goods(created_at);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_integral_goods_status ON integral_goods(status);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_integral_goods_category_status ON integral_goods_category(status);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_integral_points_goods_status ON integral_points_goods(status);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_integral_points_goods_category_status ON integral_points_goods_category(status);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_lord_record_created_at ON lord_record(created_at);

-- 外键字段 inviter_id 缺少索引
CREATE INDEX idx_member_inviter_id ON member(inviter_id);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_member_created_at ON member(created_at);

-- 时间字段 updated_at 缺少索引，影响查询性能
CREATE INDEX idx_member_updated_at ON member(updated_at);

-- 时间字段 last_login_time 缺少索引，影响查询性能
CREATE INDEX idx_member_last_login_time ON member(last_login_time);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_member_status ON member(status);

-- 外键字段 member_id 缺少索引
CREATE INDEX idx_member_address_member_id ON member_address(member_id);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_member_address_created_at ON member_address(created_at);

-- 外键字段 member_id 缺少索引
CREATE INDEX idx_member_bank_member_id ON member_bank(member_id);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_member_bank_created_at ON member_bank(created_at);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_member_card_status ON member_card(status);

-- 外键字段 template_id 缺少索引
CREATE INDEX idx_member_coupon_template_id ON member_coupon(template_id);

-- 外键字段 member_id 缺少索引
CREATE INDEX idx_member_coupon_member_id ON member_coupon(member_id);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_member_coupon_status ON member_coupon(status);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_member_level_created_at ON member_level(created_at);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_member_level_status ON member_level(status);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_member_qiandao_log_created_at ON member_qiandao_log(created_at);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_member_tag_status ON member_tag(status);

-- 外键字段 member_id 缺少索引
CREATE INDEX idx_money_log_member_id ON money_log(member_id);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_money_log_created_at ON money_log(created_at);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_newer_present_status ON newer_present(status);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_news_created_at ON news(created_at);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_news_status ON news(status);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_news_category_status ON news_category(status);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_notice_created_at ON notice(created_at);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_notice_status ON notice(status);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_odds_group_created_at ON odds_group(created_at);

-- 时间字段 update_time 缺少索引，影响查询性能
CREATE INDEX idx_odds_group_update_time ON odds_group(update_time);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_odds_group_status ON odds_group(status);

-- 时间字段 update_time 缺少索引，影响查询性能
CREATE INDEX idx_odds_item_update_time ON odds_item(update_time);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_odds_item_created_at ON odds_item(created_at);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_odds_item_status ON odds_item(status);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_payment_chargeback_log_created_at ON payment_chargeback_log(created_at);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_payment_event_created_at ON payment_event(created_at);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_payment_idempotency_created_at ON payment_idempotency(created_at);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_payment_log_created_at ON payment_log(created_at);

-- 时间字段 updated_at 缺少索引，影响查询性能
CREATE INDEX idx_payment_log_updated_at ON payment_log(updated_at);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_payment_refund_created_at ON payment_refund(created_at);

-- 时间字段 updated_at 缺少索引，影响查询性能
CREATE INDEX idx_payment_refund_updated_at ON payment_refund(updated_at);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_payment_risk_log_created_at ON payment_risk_log(created_at);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_popularize_log_created_at ON popularize_log(created_at);

-- 外键字段 prize_id 缺少索引
CREATE INDEX idx_prize_give_log_prize_id ON prize_give_log(prize_id);

-- 外键字段 to_uid 缺少索引
CREATE INDEX idx_prize_give_log_to_uid ON prize_give_log(to_uid);

-- 外键字段 from_uid 缺少索引
CREATE INDEX idx_prize_give_log_from_uid ON prize_give_log(from_uid);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_prize_give_log_created_at ON prize_give_log(created_at);

-- 外键字段 member_id 缺少索引
CREATE INDEX idx_prize_record_member_id ON prize_record(member_id);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_prize_record_created_at ON prize_record(created_at);

-- 时间字段 updated_at 缺少索引，影响查询性能
CREATE INDEX idx_prize_record_updated_at ON prize_record(updated_at);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_prize_record_status ON prize_record(status);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_probability_version_created_at ON probability_version(created_at);

-- 时间字段 effective_time 缺少索引，影响查询性能
CREATE INDEX idx_probability_version_effective_time ON probability_version(effective_time);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_qiandao_log_created_at ON qiandao_log(created_at);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_rank_prize_log_created_at ON rank_prize_log(created_at);

-- 外键字段 member_id 缺少索引
CREATE INDEX idx_recharge_order_member_id ON recharge_order(member_id);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_recharge_order_created_at ON recharge_order(created_at);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_red_packet_created_at ON red_packet(created_at);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_red_packet_status ON red_packet(status);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_risk_alert_created_at ON risk_alert(created_at);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_risk_alert_status ON risk_alert(status);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_security_log_created_at ON security_log(created_at);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_security_protect_log_created_at ON security_protect_log(created_at);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_short_link_created_at ON short_link(created_at);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_short_link_status ON short_link(status);

-- 时间字段 updated_at 缺少索引，影响查询性能
CREATE INDEX idx_sys_config_updated_at ON sys_config(updated_at);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_sys_reward_created_at ON sys_reward(created_at);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_sys_reward_status ON sys_reward(status);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_system_bank_status ON system_bank(status);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_task_status ON task(status);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_tower_level_created_at ON tower_level(created_at);

-- 时间字段 updated_at 缺少索引，影响查询性能
CREATE INDEX idx_tower_level_updated_at ON tower_level(updated_at);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_tower_levels_status ON tower_levels(status);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_upload_file_created_at ON upload_file(created_at);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_upload_files_created_at ON upload_files(created_at);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_version_manager_status ON version_manager(status);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_welfare_pool_created_at ON welfare_pool(created_at);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_welfare_pool_status ON welfare_pool(status);

-- 时间字段 created_at 缺少索引，影响查询性能
CREATE INDEX idx_welfare_room_created_at ON welfare_room(created_at);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_welfare_room_status ON welfare_room(status);

-- 外键字段 room_id 缺少索引
CREATE INDEX idx_welfare_room_goods_room_id ON welfare_room_goods(room_id);

-- 外键字段 member_id 缺少索引
CREATE INDEX idx_withdrawal_member_id ON withdrawal(member_id);

-- 状态字段 status 缺少索引，影响过滤性能
CREATE INDEX idx_withdrawal_status ON withdrawal(status);

-- =============================================
-- 外键约束
-- =============================================

ALTER TABLE blind_box ADD CONSTRAINT fk_blind_box_odds_group_id
  FOREIGN KEY (odds_group_id) REFERENCES odds_group(id);

ALTER TABLE blind_box_goods ADD CONSTRAINT fk_blind_box_goods_box_id
  FOREIGN KEY (box_id) REFERENCES blind_box(id);

ALTER TABLE blind_box_order ADD CONSTRAINT fk_blind_box_order_box_id
  FOREIGN KEY (box_id) REFERENCES blind_box(id);

ALTER TABLE blind_box_order ADD CONSTRAINT fk_blind_box_order_member_id
  FOREIGN KEY (member_id) REFERENCES member(id);

ALTER TABLE buy_plan ADD CONSTRAINT fk_buy_plan_box_id
  FOREIGN KEY (box_id) REFERENCES blind_box(id);

ALTER TABLE country_currency ADD CONSTRAINT fk_country_currency_currency_id
  FOREIGN KEY (currency_id) REFERENCES currency(id);

ALTER TABLE ddp_probability ADD CONSTRAINT fk_ddp_probability_box_id
  FOREIGN KEY (box_id) REFERENCES blind_box(id);

ALTER TABLE ddp_record ADD CONSTRAINT fk_ddp_record_member_id
  FOREIGN KEY (member_id) REFERENCES member(id);

ALTER TABLE goods ADD CONSTRAINT fk_goods_category_id
  FOREIGN KEY (category_id) REFERENCES goods_category(id);

ALTER TABLE goods_order ADD CONSTRAINT fk_goods_order_member_id
  FOREIGN KEY (member_id) REFERENCES member(id);

ALTER TABLE member ADD CONSTRAINT fk_member_inviter_id
  FOREIGN KEY (inviter_id) REFERENCES member(id);

ALTER TABLE member_address ADD CONSTRAINT fk_member_address_member_id
  FOREIGN KEY (member_id) REFERENCES member(id);

ALTER TABLE member_bank ADD CONSTRAINT fk_member_bank_member_id
  FOREIGN KEY (member_id) REFERENCES member(id);

ALTER TABLE member_coupon ADD CONSTRAINT fk_member_coupon_template_id
  FOREIGN KEY (template_id) REFERENCES coupon_template(id);

ALTER TABLE member_coupon ADD CONSTRAINT fk_member_coupon_member_id
  FOREIGN KEY (member_id) REFERENCES member(id);

ALTER TABLE money_log ADD CONSTRAINT fk_money_log_member_id
  FOREIGN KEY (member_id) REFERENCES member(id);

ALTER TABLE prize_give_log ADD CONSTRAINT fk_prize_give_log_prize_id
  FOREIGN KEY (prize_id) REFERENCES prize_record(id);

ALTER TABLE prize_give_log ADD CONSTRAINT fk_prize_give_log_to_uid
  FOREIGN KEY (to_uid) REFERENCES member(id);

ALTER TABLE prize_give_log ADD CONSTRAINT fk_prize_give_log_from_uid
  FOREIGN KEY (from_uid) REFERENCES member(id);

ALTER TABLE prize_record ADD CONSTRAINT fk_prize_record_member_id
  FOREIGN KEY (member_id) REFERENCES member(id);

ALTER TABLE probability_version ADD CONSTRAINT fk_probability_version_odds_group_id
  FOREIGN KEY (odds_group_id) REFERENCES odds_group(id);

ALTER TABLE recharge_order ADD CONSTRAINT fk_recharge_order_member_id
  FOREIGN KEY (member_id) REFERENCES member(id);

ALTER TABLE welfare_room_goods ADD CONSTRAINT fk_welfare_room_goods_room_id
  FOREIGN KEY (room_id) REFERENCES welfare_room(id);

ALTER TABLE withdrawal ADD CONSTRAINT fk_withdrawal_member_id
  FOREIGN KEY (member_id) REFERENCES member(id);

