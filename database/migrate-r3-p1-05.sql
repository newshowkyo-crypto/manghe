-- R3-P1-05: 后台管理缺失表补充
-- 这些表用于支持后台 93 页的完整 CRUD 功能

-- 购买方案
CREATE TABLE IF NOT EXISTS blind_box_buy (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  box_id INTEGER,
  name TEXT,
  price REAL DEFAULT 0,
  quantity INTEGER DEFAULT 1,
  status INTEGER DEFAULT 1,
  sort INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);

-- 领主记录
CREATE TABLE IF NOT EXISTS blind_box_lord_record (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  box_id INTEGER,
  member_id INTEGER,
  prize_id INTEGER,
  created_at TEXT DEFAULT (datetime('now'))
);

-- 对碰保底商品
CREATE TABLE IF NOT EXISTS blind_box_match_guarantee_goods (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  rate REAL DEFAULT 0,
  status INTEGER DEFAULT 1,
  sort INTEGER DEFAULT 0
);

-- 对碰概率配置
CREATE TABLE IF NOT EXISTS blind_box_match_probability (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  rate REAL DEFAULT 0,
  status INTEGER DEFAULT 1
);

-- 对碰中奖记录
CREATE TABLE IF NOT EXISTS blind_box_match_win_record (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  match_id INTEGER,
  prize_name TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

-- 消费等级
CREATE TABLE IF NOT EXISTS consumption_level (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  threshold REAL DEFAULT 0,
  rebate REAL DEFAULT 0,
  status INTEGER DEFAULT 1
);

-- 合作申请
CREATE TABLE IF NOT EXISTS cooperation_apply (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  applicant TEXT,
  type TEXT,
  status INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);

-- 商城优惠券
CREATE TABLE IF NOT EXISTS coupon_shop (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  amount REAL DEFAULT 0,
  threshold REAL DEFAULT 0,
  status INTEGER DEFAULT 1
);

-- 积分优惠券
CREATE TABLE IF NOT EXISTS coupon_integral (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  points INTEGER DEFAULT 0,
  status INTEGER DEFAULT 1
);

-- 优惠券
CREATE TABLE IF NOT EXISTS coupon (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  type TEXT,
  amount REAL DEFAULT 0,
  status INTEGER DEFAULT 1
);

-- 开奖审计
CREATE TABLE IF NOT EXISTS draw_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  box_id INTEGER,
  user_id INTEGER,
  prize_name TEXT,
  rate REAL DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);

-- 汇率
CREATE TABLE IF NOT EXISTS exchange_rate (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  from_currency TEXT,
  to_currency TEXT,
  rate REAL DEFAULT 1
);

-- 商品菜单
CREATE TABLE IF NOT EXISTS goods_menu (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  parent_id INTEGER DEFAULT 0,
  status INTEGER DEFAULT 1,
  sort INTEGER DEFAULT 0
);

-- 积分商品
CREATE TABLE IF NOT EXISTS integral_points_goods (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  points INTEGER DEFAULT 0,
  stock INTEGER DEFAULT 0,
  status INTEGER DEFAULT 1
);

-- 积分商品分类
CREATE TABLE IF NOT EXISTS integral_points_goods_category (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  status INTEGER DEFAULT 1,
  sort INTEGER DEFAULT 0
);

-- 一周限定
CREATE TABLE IF NOT EXISTS newer_present (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  reward REAL DEFAULT 0,
  status INTEGER DEFAULT 1
);

-- 支付拒付日志
CREATE TABLE IF NOT EXISTS payment_chargeback_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no TEXT,
  reason TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

-- 支付风控日志
CREATE TABLE IF NOT EXISTS payment_risk_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no TEXT,
  risk_type TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

-- 签到记录
CREATE TABLE IF NOT EXISTS qiandao_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  day INTEGER,
  reward REAL DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);

-- 排行榜信息
CREATE TABLE IF NOT EXISTS rank_info (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  rank INTEGER,
  value REAL DEFAULT 0,
  date TEXT
);

-- 风控设置
CREATE TABLE IF NOT EXISTS risk_settings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT UNIQUE,
  value TEXT
);

-- 安全保护日志
CREATE TABLE IF NOT EXISTS security_protect_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  type TEXT,
  reason TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

-- 安全保护设置
CREATE TABLE IF NOT EXISTS security_protect_settings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT UNIQUE,
  value TEXT
);

-- 系统银行
CREATE TABLE IF NOT EXISTS system_bank (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  code TEXT,
  status INTEGER DEFAULT 1
);

-- 爬塔等级
CREATE TABLE IF NOT EXISTS tower_levels (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  level INTEGER,
  name TEXT,
  pass_rate REAL DEFAULT 0,
  reward TEXT,
  status INTEGER DEFAULT 1,
  sort INTEGER DEFAULT 0
);

-- 上传文件
CREATE TABLE IF NOT EXISTS upload_files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  path TEXT,
  size INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);

-- 版本管理
CREATE TABLE IF NOT EXISTS version_manager (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  version TEXT,
  changelog TEXT,
  force INTEGER DEFAULT 0,
  status INTEGER DEFAULT 1
);

-- 配置表（统一使用 sys_config，但为兼容后台页面创建视图）
-- 注意：config_website, config_overseas 等表在原版中可能存在，这里用 sys_config 替代
