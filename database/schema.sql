-- V6MAX SQLite Schema
-- 由生产库 v6max.db 逆向导出（145 表 + 49 索引）
-- 用途：新环境初始化基线。生产库经多次 ALTER 增量演进，此文件为当前完整快照。
PRAGMA foreign_keys = OFF;

-- ============ TABLES (145) ============

CREATE TABLE admin (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  username    TEXT UNIQUE NOT NULL,
  password    TEXT NOT NULL,
  nickname    TEXT,
  group_id    INTEGER DEFAULT 1,
  status      INTEGER DEFAULT 1,
  last_login  TEXT,
  created_at  TEXT DEFAULT (datetime('now'))
, session_version INTEGER NOT NULL DEFAULT 0);

CREATE TABLE admin_audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_id INTEGER,
      admin_username TEXT,
      action TEXT NOT NULL,
      resource TEXT,
      resource_id TEXT,
      details TEXT,
      ip TEXT,
      user_agent TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );

CREATE TABLE admin_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_id    INTEGER,
  action      TEXT,
  url         TEXT,
  ip          TEXT,
  created_at  TEXT DEFAULT (datetime('now'))
);

CREATE TABLE advert (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  position  TEXT NOT NULL,         -- home_banner/popup/etc
  image     TEXT,
  link      TEXT,
  sort      INTEGER DEFAULT 0,
  status    INTEGER DEFAULT 1,
  start_at  TEXT,
  end_at    TEXT
, "name" TEXT, "name_en" TEXT, "name_es" TEXT, "cover" TEXT, "text_config" TEXT, "text_config_en" TEXT, "text_config_es" TEXT, "link_url" TEXT, "link_url_type" INTEGER, "type" INTEGER, "news_id" INTEGER DEFAULT 0, "a_type" INTEGER DEFAULT 0, "z_id" INTEGER DEFAULT 0, "created_at" TEXT, "updated_at" TEXT);

CREATE TABLE agreement (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  type      TEXT UNIQUE NOT NULL,  -- user/privacy/about
  title     TEXT,
  content   TEXT,
  updated_at TEXT DEFAULT (datetime('now'))
, "keyword" TEXT, "title_en" TEXT, "title_es" TEXT, "content_en" TEXT, "content_es" TEXT, "sort" INTEGER DEFAULT 0, "status" INTEGER DEFAULT 1, "created_at" TEXT, "name" TEXT);

CREATE TABLE app_version (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  platform    TEXT NOT NULL,       -- ios/android
  version     TEXT NOT NULL,
  download_url TEXT,
  is_force    INTEGER DEFAULT 0,
  change_log  TEXT,
  created_at  TEXT DEFAULT (datetime('now'))
);

CREATE TABLE attribution_outbox (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id TEXT NOT NULL UNIQUE,
    order_id INTEGER,
    order_no TEXT,
    member_id INTEGER NOT NULL,
    event_type TEXT NOT NULL,
    payload TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    retry_count INTEGER NOT NULL DEFAULT 0,
    max_retries INTEGER NOT NULL DEFAULT 5,
    next_retry_at TEXT,
    dead_letter_reason TEXT,
    ack_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

CREATE TABLE auth_group (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  rules       TEXT,            -- JSON 权限规则列表
  status      INTEGER DEFAULT 1
);

CREATE TABLE blind_box (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  cover_image   TEXT,
  desc_text     TEXT,
  box_type      TEXT DEFAULT 'normal',  -- normal/yfs/ddp/lord/luckyBag/ring/pt/welfare
  price         REAL NOT NULL,
  original_price REAL,
  odds_group_id INTEGER,
  buy_plan_id   INTEGER,
  stock         INTEGER DEFAULT -1,     -- -1不限制
  sales_count   INTEGER DEFAULT 0,
  status        INTEGER DEFAULT 1,      -- 1上架 0下架
  sort          INTEGER DEFAULT 0,
  is_hot        INTEGER DEFAULT 0,
  is_new        INTEGER DEFAULT 0,
  extra_config  TEXT,                   -- JSON, 各玩法特殊配置
  created_at    TEXT DEFAULT (datetime('now')),
  updated_at    TEXT DEFAULT (datetime('now')), "title_en" TEXT, "title_es" TEXT, "footer_image" TEXT, "label" TEXT, "label_en" TEXT, "label_es" TEXT, "integral_price" REAL DEFAULT 0, "integral2_dikou_rmb" REAL DEFAULT 0, "value_range" TEXT, "buy_data" TEXT, "buy_plan" TEXT, "freight_merge" INTEGER DEFAULT 0, "lottery_rules" TEXT, "info" TEXT, "info_en" TEXT, "info_es" TEXT, "xiaoliang" INTEGER DEFAULT 0, "baodi" INTEGER DEFAULT 0, "baodi_data" TEXT, "a_type" INTEGER DEFAULT 1, "pk_integer" TEXT, "queue_mode" INTEGER DEFAULT 1, "open_animation" TEXT, "match_accumulate_enabled" INTEGER DEFAULT 0, "match_accumulate_threshold" INTEGER DEFAULT 0, "match_accumulate_min" INTEGER DEFAULT 0, "match_accumulate_max" INTEGER DEFAULT 0, "lock_enabled" INTEGER DEFAULT 0, "lock_duration" INTEGER DEFAULT 0, "lock_trigger_percent" INTEGER DEFAULT 0, "tower_play_mode" INTEGER DEFAULT 1, "total_box_count" INTEGER DEFAULT 0, "is_new_user_discount" INTEGER DEFAULT 0, "lord_reward" INTEGER DEFAULT 0, "last_goods_id" INTEGER DEFAULT 0, "create_time" TEXT, "update_time" TEXT, "title" TEXT, "image" TEXT, "type" INTEGER DEFAULT 7, xiang_count INTEGER DEFAULT 10,
  FOREIGN KEY (odds_group_id) REFERENCES odds_group(id)
);

CREATE TABLE blind_box_buy (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  box_id INTEGER,
  name TEXT,
  price REAL DEFAULT 0,
  quantity INTEGER DEFAULT 1,
  status INTEGER DEFAULT 1,
  sort INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE blind_box_goods (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  box_id        INTEGER NOT NULL,
  goods_name    TEXT NOT NULL,
  goods_image   TEXT,
  goods_level   TEXT,                   -- SSR/SR/R/N 等
  rate          REAL NOT NULL,          -- 普通概率
  demo_rate     REAL DEFAULT 0,         -- 试玩概率
  star_rate     REAL DEFAULT 0,         -- 测试概率
  stock         INTEGER DEFAULT -1,
  prize_value   REAL DEFAULT 0,
  sort          INTEGER DEFAULT 0,
  is_guarantee  INTEGER DEFAULT 0,      -- 保底品
  status        INTEGER DEFAULT 1,
  created_at    TEXT DEFAULT (datetime('now')), "name_en" TEXT, "name_es" TEXT, "image" TEXT, "odds_group_id" INTEGER DEFAULT 0, "value" REAL DEFAULT 0, "level" TEXT, "probability" REAL DEFAULT 0, "probability_version_id" INTEGER DEFAULT 0, "quantity" INTEGER DEFAULT 0, "sold" INTEGER DEFAULT 0, "is_lucky" INTEGER DEFAULT 0, "is_guaranteed" INTEGER DEFAULT 0, "animation_type" TEXT, "create_time" TEXT, "update_time" TEXT, "lottery_bg" TEXT, "image_bg" TEXT, "odds_title_text" TEXT, "odds_sort_text" TEXT, row_type TEXT, "odds_id" INTEGER, "is_lord_certificate" INTEGER DEFAULT 0, "tower_effect" INTEGER DEFAULT 0, "odds_lottery_bg_text" TEXT, "blind_box_text" TEXT, "status_text" TEXT,
  FOREIGN KEY (box_id) REFERENCES blind_box(id)
);

CREATE TABLE blind_box_lord_record (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  box_id INTEGER,
  member_id INTEGER,
  prize_id INTEGER,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE blind_box_match_guarantee_goods (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  rate REAL DEFAULT 0,
  status INTEGER DEFAULT 1,
  sort INTEGER DEFAULT 0
);

CREATE TABLE blind_box_match_probability (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  rate REAL DEFAULT 0,
  status INTEGER DEFAULT 1
);

CREATE TABLE blind_box_match_win_record (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  match_id INTEGER,
  prize_name TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE "blind_box_order" (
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

CREATE TABLE blind_box_order_contract(
 order_no TEXT PRIMARY KEY REFERENCES blind_box_order(order_no),member_id INTEGER NOT NULL,
 currency TEXT NOT NULL,unit_price_minor INTEGER NOT NULL,total_minor INTEGER NOT NULL,
 source_currency TEXT NOT NULL,source_unit_minor INTEGER NOT NULL,source_total_minor INTEGER NOT NULL,
 rate_snapshot TEXT NOT NULL,rounding_rule TEXT NOT NULL,contract_version INTEGER NOT NULL DEFAULT 2);

CREATE TABLE blind_box_xiang(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    blind_box_id INTEGER NOT NULL,
    xiang_number INTEGER NOT NULL,
    status INTEGER NOT NULL DEFAULT 0,
    locked_by INTEGER,
    locked_at TEXT,
    queue_member_id INTEGER,
    queue_at TEXT,
    created_at TEXT NOT NULL DEFAULT(datetime('now')),
    UNIQUE(blind_box_id, xiang_number)
  );

CREATE TABLE blind_box_xiang_event(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    blind_box_id INTEGER NOT NULL,
    xiang_number INTEGER NOT NULL,
    member_id INTEGER,
    event_type TEXT NOT NULL,
    from_status INTEGER,
    to_status INTEGER,
    created_at TEXT NOT NULL DEFAULT(datetime('now'))
  );

CREATE TABLE buy_plan (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  box_id      INTEGER,
  name        TEXT,
  count       INTEGER NOT NULL,         -- 几连抽
  price       REAL NOT NULL,
  discount    REAL DEFAULT 1.0,
  sort        INTEGER DEFAULT 0,
  FOREIGN KEY (box_id) REFERENCES blind_box(id)
);

CREATE TABLE card (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  type        TEXT,          -- reduce/times/boost
  value       REAL,
  valid_days  INTEGER DEFAULT 7,
  icon        TEXT,
  sort        INTEGER DEFAULT 0,
  status      INTEGER DEFAULT 1
);

CREATE TABLE cdkey (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  code        TEXT UNIQUE NOT NULL,
  reward_type TEXT,
  reward_val  REAL,
  total       INTEGER DEFAULT 1,
  used        INTEGER DEFAULT 0,
  start_at    TEXT,
  end_at      TEXT,
  created_at  TEXT DEFAULT (datetime('now'))
);

CREATE TABLE cdkey_redeem_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    member_id INTEGER NOT NULL,
    cdkey_id INTEGER NOT NULL,
    code TEXT NOT NULL,
    reward_type TEXT NOT NULL,
    reward_val REAL NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(member_id, cdkey_id)
  );

CREATE TABLE commission_ledger (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    member_id INTEGER NOT NULL,
    source_type TEXT NOT NULL,
    source_id TEXT NOT NULL,
    currency TEXT NOT NULL,
    amount_minor INTEGER NOT NULL,
    status INTEGER NOT NULL DEFAULT 0,
    settled_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(member_id, source_type, source_id)
  );

CREATE TABLE complaint (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id   INTEGER NOT NULL,
  order_no    TEXT,
  type        TEXT,
  content     TEXT,
  images      TEXT,            -- JSON
  status      INTEGER DEFAULT 0, -- 0待处理 1处理中 2已解决
  reply       TEXT,
  created_at  TEXT DEFAULT (datetime('now')),
  updated_at  TEXT DEFAULT (datetime('now'))
);

CREATE TABLE complaint_reason (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_category INTEGER DEFAULT 1,        -- 1=盲盒 2=商城 3=其他
  reason_text TEXT NOT NULL,
  reason_text_en TEXT,
  reason_text_es TEXT,
  sort INTEGER DEFAULT 0,
  status INTEGER DEFAULT 1,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT
);

CREATE TABLE compliance_region (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  region_code TEXT NOT NULL,
  region_name TEXT,
  policy TEXT,
  status INTEGER DEFAULT 1,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
, min_age INTEGER DEFAULT 18, age_restriction TEXT);

CREATE TABLE config_admin_safe (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL,
  value TEXT,
  group_name TEXT,
  label TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE config_base (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL,
  value TEXT,
  group_name TEXT,
  label TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE config_canshu (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL,
  value TEXT,
  group_name TEXT,
  label TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE config_email (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL,
  value TEXT,
  group_name TEXT,
  label TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE config_fenxiao (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL,
  value TEXT,
  group_name TEXT,
  label TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE config_freight (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  region TEXT,
  price REAL DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE config_maintenance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  enabled INTEGER DEFAULT 0,
  message TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE config_overseas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL,
  value TEXT,
  group_name TEXT,
  label TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE config_qiandao (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  day INTEGER,
  reward REAL DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE config_recharge (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  amount REAL DEFAULT 0,
  bonus REAL DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE config_short_link (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL,
  value TEXT,
  group_name TEXT,
  label TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE config_transfer (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL,
  value TEXT,
  group_name TEXT,
  label TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE config_upload (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL,
  value TEXT,
  group_name TEXT,
  label TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE config_website (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL,
  value TEXT,
  group_name TEXT,
  label TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE consumption_level (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  threshold REAL DEFAULT 0,
  rebate REAL DEFAULT 0,
  status INTEGER DEFAULT 1
);

CREATE TABLE cooperation (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT,
  mobile      TEXT,
  email       TEXT,
  content     TEXT,
  status      INTEGER DEFAULT 0,
  created_at  TEXT DEFAULT (datetime('now'))
);

CREATE TABLE cooperation_apply (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  applicant TEXT,
  type TEXT,
  status INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE country_currency (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  country_code TEXT NOT NULL,
  country_name TEXT NOT NULL,
  currency_id  INTEGER, status INTEGER DEFAULT 1,
  FOREIGN KEY (currency_id) REFERENCES currency(id)
);

CREATE TABLE coupon (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  type TEXT,
  amount REAL DEFAULT 0,
  status INTEGER DEFAULT 1
);

CREATE TABLE coupon_integral (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  points INTEGER DEFAULT 0,
  status INTEGER DEFAULT 1
);

CREATE TABLE coupon_shop (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  amount REAL DEFAULT 0,
  threshold REAL DEFAULT 0,
  status INTEGER DEFAULT 1
);

CREATE TABLE coupon_template (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  type          TEXT DEFAULT 'amount',  -- amount/percent/free_ship
  value         REAL NOT NULL,
  min_amount    REAL DEFAULT 0,
  scope         TEXT DEFAULT 'all',     -- all/box/shop/integral
  total         INTEGER DEFAULT 0,      -- 0不限
  per_limit     INTEGER DEFAULT 1,
  valid_days    INTEGER DEFAULT 30,
  start_at      TEXT,
  end_at        TEXT,
  status        INTEGER DEFAULT 1,
  created_at    TEXT DEFAULT (datetime('now'))
);

CREATE TABLE currency (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  code     TEXT UNIQUE NOT NULL,  -- USD/BRL/CNY
  name     TEXT NOT NULL,
  symbol   TEXT,
  status   INTEGER DEFAULT 1
, sort INTEGER DEFAULT 0);

CREATE TABLE currency_rate (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  from_code   TEXT NOT NULL,
  to_code     TEXT NOT NULL,
  rate        REAL NOT NULL,
  updated_at  TEXT DEFAULT (datetime('now')),
  UNIQUE(from_code, to_code)
);

CREATE TABLE ddp_event(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    member_id INTEGER NOT NULL,
    box_id INTEGER NOT NULL,
    event_type TEXT NOT NULL,
    goods_id INTEGER,
    is_win INTEGER,
    accumulate_count INTEGER,
    created_at TEXT NOT NULL DEFAULT(datetime('now'))
  );

CREATE TABLE ddp_guarantee_goods (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  goods_name  TEXT NOT NULL,
  goods_image TEXT,
  sort        INTEGER DEFAULT 0
);

CREATE TABLE ddp_member_state(
    member_id INTEGER NOT NULL,
    box_id INTEGER NOT NULL,
    wish_goods_id INTEGER,
    accumulate_count INTEGER NOT NULL DEFAULT 0,
    guarantee_threshold INTEGER NOT NULL DEFAULT 10,
    updated_at TEXT NOT NULL DEFAULT(datetime('now')),
    PRIMARY KEY(member_id, box_id)
  );

CREATE TABLE ddp_probability (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  box_id      INTEGER,
  win_rate    REAL NOT NULL,
  status      INTEGER DEFAULT 1,
  FOREIGN KEY (box_id) REFERENCES blind_box(id)
);

CREATE TABLE ddp_record (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id   INTEGER NOT NULL,
  box_id      INTEGER NOT NULL,
  is_win      INTEGER DEFAULT 0,
  prize_id    INTEGER,
  created_at  TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (member_id) REFERENCES member(id)
);

CREATE TABLE draw_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  box_id INTEGER,
  user_id INTEGER,
  prize_name TEXT,
  rate REAL DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
, old_goods_id INTEGER, old_goods_name TEXT, old_goods_level TEXT, new_goods_id INTEGER, new_goods_name TEXT, new_goods_level TEXT, odds_id INTEGER, odds_group_id INTEGER, version_id INTEGER, snapshot_hash TEXT, redraw_count INTEGER);

CREATE TABLE exchange_rate (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  from_currency TEXT,
  to_currency TEXT,
  rate REAL DEFAULT 1
);

CREATE TABLE front_button (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  key     TEXT UNIQUE NOT NULL,
  label   TEXT,
  icon    TEXT,
  link    TEXT,
  sort    INTEGER DEFAULT 0,
  status  INTEGER DEFAULT 1
, "scene" TEXT, "code" TEXT, "title_en" TEXT, "title_es" TEXT, "image" TEXT, "action_type" TEXT, "action_value" TEXT, "module_key" TEXT, "style" TEXT);

CREATE TABLE goods (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id   INTEGER,
  name          TEXT NOT NULL,
  cover         TEXT,
  images        TEXT,                   -- JSON array
  price         REAL NOT NULL,
  original_price REAL,
  stock         INTEGER DEFAULT 0,
  sales         INTEGER DEFAULT 0,
  desc_text     TEXT,
  status        INTEGER DEFAULT 1,
  sort          INTEGER DEFAULT 0,
  created_at    TEXT DEFAULT (datetime('now')), "name_en" TEXT, "name_es" TEXT, "cover_image" TEXT, "integral_price" REAL DEFAULT 0, "sales_count" INTEGER DEFAULT 0, "remark" TEXT,
  FOREIGN KEY (category_id) REFERENCES goods_category(id)
);

CREATE TABLE goods_category (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  name     TEXT NOT NULL,
  icon     TEXT,
  sort     INTEGER DEFAULT 0,
  status   INTEGER DEFAULT 1,
  parent_id INTEGER DEFAULT 0
, "name_en" TEXT, "name_es" TEXT, "remark" TEXT);

CREATE TABLE goods_menu (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  parent_id INTEGER DEFAULT 0,
  status INTEGER DEFAULT 1,
  sort INTEGER DEFAULT 0
);

CREATE TABLE goods_order (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no    TEXT UNIQUE NOT NULL,
  member_id   INTEGER NOT NULL,
  goods_id    INTEGER NOT NULL,
  qty         INTEGER DEFAULT 1,
  price       REAL NOT NULL,
  total       REAL NOT NULL,
  address_id  INTEGER,
  status      INTEGER DEFAULT 0,   -- 0待支付 1已付 2已发货 3已签收 9取消
  tracking_no TEXT,
  created_at  TEXT DEFAULT (datetime('now')), currency TEXT DEFAULT "CNY",
  FOREIGN KEY (member_id) REFERENCES member(id)
);

CREATE TABLE goods_order_aftersale (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL REFERENCES goods_order(id),
    order_no TEXT NOT NULL,
    member_id INTEGER NOT NULL,
    type TEXT NOT NULL,
    reason TEXT NOT NULL,
    status INTEGER NOT NULL DEFAULT 0,
    refund_minor INTEGER,
    images TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

CREATE TABLE goods_order_coupon (
    order_id INTEGER PRIMARY KEY REFERENCES goods_order(id),
    member_coupon_id INTEGER NOT NULL,
    template_id INTEGER NOT NULL,
    coupon_currency TEXT NOT NULL,
    discount_minor INTEGER NOT NULL,
    contract_version INTEGER NOT NULL DEFAULT 2
  );

CREATE TABLE goods_order_event (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL REFERENCES goods_order(id),
    order_no TEXT NOT NULL,
    member_id INTEGER NOT NULL,
    event_type TEXT NOT NULL,
    from_status INTEGER,
    to_status INTEGER,
    detail TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

CREATE TABLE goods_order_freight (
    order_id INTEGER PRIMARY KEY REFERENCES goods_order(id),
    region TEXT NOT NULL,
    freight_currency TEXT NOT NULL,
    freight_minor INTEGER NOT NULL,
    contract_version INTEGER NOT NULL DEFAULT 2
  );

CREATE TABLE goods_order_payment (
    order_id INTEGER PRIMARY KEY REFERENCES goods_order(id),
    amount_version INTEGER NOT NULL DEFAULT 2,
    source_currency TEXT NOT NULL,
    source_unit_minor INTEGER NOT NULL,
    settlement_currency TEXT NOT NULL,
    settlement_unit_minor INTEGER NOT NULL,
    settlement_total_minor INTEGER NOT NULL,
    rate REAL NOT NULL,
    rate_version TEXT NOT NULL,
    quote_hash TEXT NOT NULL,
    goods_name TEXT NOT NULL,
    goods_image TEXT,
    paid_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

CREATE TABLE goods_order_refund (
    refund_no TEXT PRIMARY KEY,
    order_id INTEGER REFERENCES goods_order(id),
    order_no TEXT NOT NULL,
    member_id INTEGER NOT NULL,
    aftersale_id INTEGER REFERENCES goods_order_aftersale(id),
    refund_minor INTEGER NOT NULL,
    refund_currency TEXT NOT NULL,
    reason TEXT NOT NULL,
    status TEXT NOT NULL,
    third_party_no TEXT,
    third_party_response TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

CREATE TABLE idempotency_log (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      member_id   INTEGER NOT NULL,
      action      TEXT NOT NULL,
      request_id  TEXT NOT NULL,
      body_hash   TEXT NOT NULL,
      result_json TEXT,
      created_at  TEXT DEFAULT (datetime('now')),
      UNIQUE(member_id, action, request_id)
    );

CREATE TABLE integral_goods (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id   INTEGER,
  name          TEXT NOT NULL,
  cover         TEXT,
  integral_price INTEGER NOT NULL,
  stock         INTEGER DEFAULT 0,
  sort          INTEGER DEFAULT 0,
  status        INTEGER DEFAULT 1,
  created_at    TEXT DEFAULT (datetime('now'))
);

CREATE TABLE integral_goods_category (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  name     TEXT NOT NULL,
  sort     INTEGER DEFAULT 0,
  status   INTEGER DEFAULT 1
);

CREATE TABLE integral_order (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    member_id INTEGER NOT NULL,
    goods_id INTEGER NOT NULL,
    address_id INTEGER,
    integral INTEGER NOT NULL,
    status INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

CREATE TABLE integral_points_goods (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  points INTEGER DEFAULT 0,
  stock INTEGER DEFAULT 0,
  status INTEGER DEFAULT 1
);

CREATE TABLE integral_points_goods_category (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  status INTEGER DEFAULT 1,
  sort INTEGER DEFAULT 0
);

CREATE TABLE lord_box_status (
      box_id INTEGER PRIMARY KEY,
      total_count INTEGER NOT NULL DEFAULT 0,
      held_count INTEGER NOT NULL DEFAULT 0,
      current_lord_member_id INTEGER,
      current_lord_prize_id INTEGER,
      pool_value REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active',
      last_assigned_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

CREATE TABLE lord_event (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      box_id INTEGER NOT NULL,
      member_id INTEGER,
      event_type TEXT NOT NULL,
      xiang_number INTEGER,
      prize_id INTEGER,
      from_lord_member_id INTEGER,
      to_lord_member_id INTEGER,
      detail TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

CREATE TABLE lord_holding (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      box_id INTEGER NOT NULL,
      xiang_number INTEGER NOT NULL,
      member_id INTEGER NOT NULL,
      prize_id INTEGER,
      acquired_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(box_id, xiang_number)
    );

CREATE TABLE lord_record (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  box_id      INTEGER,
  member_id   INTEGER NOT NULL,
  prize_id    INTEGER,
  created_at  TEXT DEFAULT (datetime('now'))
);

CREATE TABLE member (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  mobile        TEXT UNIQUE,
  email         TEXT UNIQUE,
  username      TEXT UNIQUE,
  password      TEXT NOT NULL,
  nickname      TEXT,
  avatar        TEXT,
  gender        INTEGER DEFAULT 0,          -- 0未知 1男 2女
  level_id      INTEGER DEFAULT 1,
  star_level    INTEGER DEFAULT 0,
  balance       REAL DEFAULT 0,             -- 可用余额
  freeze_balance REAL DEFAULT 0,            -- 冻结余额
  integral      INTEGER DEFAULT 0,          -- 积分
  commission_income REAL DEFAULT 0,         -- 邀请佣金
  invite_code   TEXT UNIQUE,
  inviter_id    INTEGER,
  status        INTEGER DEFAULT 1,          -- 1正常 0禁用
  is_demo       INTEGER DEFAULT 0,
  register_ip   TEXT,
  last_login_ip TEXT,
  last_login_at TEXT,
  created_at    TEXT DEFAULT (datetime('now')),
  updated_at    TEXT DEFAULT (datetime('now')), "country_code" TEXT, "currency_code" TEXT, "last_login_time" TEXT, "is_new_user" INTEGER DEFAULT 0, timezone TEXT DEFAULT "Asia/Shanghai",
  FOREIGN KEY (inviter_id) REFERENCES member(id)
);

CREATE TABLE member_address (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id   INTEGER NOT NULL,
  consignee   TEXT NOT NULL,
  mobile      TEXT NOT NULL,
  country     TEXT,
  province    TEXT,
  city        TEXT,
  district    TEXT,
  detail      TEXT NOT NULL,
  postcode    TEXT,
  is_default  INTEGER DEFAULT 0,
  created_at  TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (member_id) REFERENCES member(id)
);

CREATE TABLE member_bank (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id   INTEGER NOT NULL,
  bank_name   TEXT,
  account_name TEXT,
  account_no  TEXT,
  bank_code   TEXT,
  country     TEXT,
  is_default  INTEGER DEFAULT 0,
  created_at  TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (member_id) REFERENCES member(id)
);

CREATE TABLE member_card (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id   INTEGER NOT NULL,
  card_id     INTEGER NOT NULL,
  status      INTEGER DEFAULT 0,  -- 0未使用 1已使用 2已过期
  used_at     TEXT,
  expired_at  TEXT,
  obtained_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE member_consumption_level (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  min_amount  REAL DEFAULT 0,
  icon        TEXT,
  privilege   TEXT,
  sort        INTEGER DEFAULT 0
);

CREATE TABLE member_coupon (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id   INTEGER NOT NULL,
  template_id INTEGER NOT NULL,
  status      INTEGER DEFAULT 0,  -- 0未使用 1已使用 2已过期
  used_at     TEXT,
  expired_at  TEXT,
  obtained_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (member_id) REFERENCES member(id),
  FOREIGN KEY (template_id) REFERENCES coupon_template(id)
);

CREATE TABLE member_level (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  min_consume REAL DEFAULT 0,
  max_consume REAL DEFAULT 0,
  discount    REAL DEFAULT 1.0,
  icon        TEXT,
  sort        INTEGER DEFAULT 0,
  created_at  TEXT DEFAULT (datetime('now'))
, status INTEGER DEFAULT 1);

CREATE TABLE member_qiandao_log (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id INTEGER NOT NULL,
  sign_date TEXT NOT NULL,
  reward_type TEXT,
  reward_val  REAL,
  created_at TEXT DEFAULT (datetime('now')),
  UNIQUE(member_id, sign_date)
);

CREATE TABLE member_task (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id  INTEGER NOT NULL,
  task_id    INTEGER NOT NULL,
  progress   INTEGER DEFAULT 0,
  completed  INTEGER DEFAULT 0,
  received   INTEGER DEFAULT 0,
  received_at TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  UNIQUE(member_id, task_id)
);

CREATE TABLE member_tag (
  id    INTEGER PRIMARY KEY AUTOINCREMENT,
  name  TEXT NOT NULL,
  color TEXT,
  sort  INTEGER DEFAULT 0
, status INTEGER DEFAULT 1);

CREATE TABLE member_tag_rel (
  member_id INTEGER NOT NULL,
  tag_id    INTEGER NOT NULL,
  PRIMARY KEY(member_id, tag_id)
);

CREATE TABLE money_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id   INTEGER NOT NULL,
  type        TEXT NOT NULL,       -- recharge/draw/refund/exchange/withdraw/commission
  amount      REAL NOT NULL,       -- 正增负减
  before_bal  REAL,
  after_bal   REAL,
  remark      TEXT,
  ref_no      TEXT,
  created_at  TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (member_id) REFERENCES member(id)
);

CREATE TABLE newer_present (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  reward REAL DEFAULT 0,
  status INTEGER DEFAULT 1
);

CREATE TABLE news (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id INTEGER,
  title       TEXT NOT NULL,
  cover       TEXT,
  content     TEXT,
  status      INTEGER DEFAULT 1,
  sort        INTEGER DEFAULT 0,
  created_at  TEXT DEFAULT (datetime('now'))
);

CREATE TABLE news_category (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  name     TEXT NOT NULL,
  sort     INTEGER DEFAULT 0,
  status   INTEGER DEFAULT 1
);

CREATE TABLE notice (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  title       TEXT NOT NULL,
  content     TEXT,
  type        TEXT DEFAULT 'system',
  member_id   INTEGER DEFAULT 0,  -- 0=全体
  is_read     INTEGER DEFAULT 0,
  created_at  TEXT DEFAULT (datetime('now'))
, status INTEGER DEFAULT 1);

CREATE TABLE notification_outbox (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_key TEXT NOT NULL UNIQUE,
    event_type TEXT NOT NULL,
    member_id INTEGER NOT NULL,
    channel TEXT NOT NULL DEFAULT 'inapp',
    payload TEXT NOT NULL,
    status INTEGER NOT NULL DEFAULT 0,
    retry_count INTEGER NOT NULL DEFAULT 0,
    next_retry_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

CREATE TABLE notification_preference (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    member_id INTEGER NOT NULL,
    event_type TEXT NOT NULL,
    channel TEXT NOT NULL DEFAULT 'inapp',
    enabled INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(member_id, event_type, channel)
  );

CREATE TABLE odds_group (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  desc_text   TEXT,
  status      INTEGER DEFAULT 1,
  created_at  TEXT DEFAULT (datetime('now'))
, "odds_group_name" TEXT, "box_id" INTEGER DEFAULT 0, "version" TEXT, "remark" TEXT, "update_time" TEXT);

CREATE TABLE odds_item (
  id             INTEGER PRIMARY KEY,
  group_id       INTEGER NOT NULL,
  title          TEXT NOT NULL,
  title_en       TEXT,
  title_es       TEXT,
  rate           REAL NOT NULL DEFAULT 0,
  demo_rate      REAL DEFAULT 0,
  star_rate      REAL DEFAULT 0,
  active_rate    REAL DEFAULT 0,
  rate_field     TEXT,
  sort           INTEGER DEFAULT 0,
  image          TEXT,
  image_bg       TEXT,
  lottery_bg     TEXT,
  status         INTEGER DEFAULT 1,
  update_time    INTEGER,
  created_at     TEXT DEFAULT (datetime('now'))
, "box_id" INTEGER, "odds_id" INTEGER);

CREATE TABLE payment_chargeback_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no TEXT,
  reason TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE payment_event (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id TEXT UNIQUE NOT NULL,
  event_type TEXT NOT NULL,
  payment_no TEXT,
  member_id INTEGER,
  payload TEXT,
  processed INTEGER DEFAULT 0,
  processed_at TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE payment_idempotency (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_key TEXT UNIQUE NOT NULL,
  member_id INTEGER NOT NULL,
  payment_no TEXT,
  request_hash TEXT NOT NULL,
  response_data TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE payment_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  payment_no TEXT UNIQUE NOT NULL,
  member_id INTEGER NOT NULL,
  order_no TEXT,
  amount REAL NOT NULL,
  amount_cents INTEGER NOT NULL,
  payment_method TEXT NOT NULL,
  payment_status TEXT NOT NULL DEFAULT 'pending',
  third_party_no TEXT,
  third_party_response TEXT,
  signed_at TEXT,
  verified_at TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE payment_refund (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  refund_no TEXT UNIQUE NOT NULL,
  payment_no TEXT NOT NULL,
  member_id INTEGER NOT NULL,
  order_no TEXT,
  refund_amount REAL NOT NULL,
  refund_amount_cents INTEGER NOT NULL,
  refund_reason TEXT,
  refund_status TEXT NOT NULL DEFAULT 'pending',
  third_party_no TEXT,
  third_party_response TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE payment_risk_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no TEXT,
  risk_type TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE popularize_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  inviter_id  INTEGER NOT NULL,
  invitee_id  INTEGER NOT NULL,
  earn_amount REAL DEFAULT 0,
  created_at  TEXT DEFAULT (datetime('now'))
);

CREATE TABLE prize_give_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  from_uid    INTEGER NOT NULL,
  to_uid      INTEGER NOT NULL,
  prize_id    INTEGER NOT NULL,
  note        TEXT,
  created_at  TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (from_uid) REFERENCES member(id),
  FOREIGN KEY (to_uid) REFERENCES member(id),
  FOREIGN KEY (prize_id) REFERENCES prize_record(id)
);

CREATE TABLE prize_record (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no      TEXT NOT NULL,
  member_id     INTEGER NOT NULL,
  box_id        INTEGER NOT NULL,
  goods_id      INTEGER NOT NULL,
  goods_name    TEXT,
  goods_image   TEXT,
  goods_level   TEXT,
  prize_value   REAL DEFAULT 0,
  status        INTEGER DEFAULT 0,   -- 0在仓库 1已兑换 2已发货 3转赠出 4已收
  exchange_integral INTEGER DEFAULT 0,
  from_give_id  INTEGER DEFAULT 0,
  version_id    INTEGER,
  created_at    TEXT DEFAULT (datetime('now')),
  updated_at    TEXT DEFAULT (datetime('now')), odds_id INTEGER, odds_group_id INTEGER, snapshot_hash TEXT, rate_at_draw REAL, in_safe_box INTEGER DEFAULT 0, address_id INTEGER DEFAULT 0, goods_source_type INTEGER DEFAULT 0, redraw_count INTEGER,
  FOREIGN KEY (member_id) REFERENCES member(id)
);

CREATE TABLE probability_version (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  odds_group_id   INTEGER NOT NULL,
  version_code    TEXT NOT NULL,
  snapshot_hash   TEXT,               -- SHA-256 of snapshot_data
  snapshot_data   TEXT,               -- JSON 快照
  rate_sum        REAL DEFAULT 100,
  is_active       INTEGER DEFAULT 0,
  created_at      TEXT DEFAULT (datetime('now')), "box_id" INTEGER DEFAULT 0, "version" TEXT, "name" TEXT, "operator" TEXT, "effective_time" TEXT, "remark" TEXT,
  UNIQUE(odds_group_id, version_code),
  FOREIGN KEY (odds_group_id) REFERENCES odds_group(id)
);

CREATE TABLE qiandao_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  day INTEGER,
  reward REAL DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE rank_info (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  rank INTEGER,
  value REAL DEFAULT 0,
  date TEXT
);

CREATE TABLE rank_prize_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id   INTEGER NOT NULL,
  prize_type  TEXT,
  prize_val   REAL,
  rank_date   TEXT,
  created_at  TEXT DEFAULT (datetime('now'))
);

CREATE TABLE recharge_order (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no    TEXT UNIQUE NOT NULL,
  member_id   INTEGER NOT NULL,
  amount      REAL NOT NULL,
  currency    TEXT DEFAULT 'USD',
  pay_channel TEXT,
  pay_status  INTEGER DEFAULT 0,   -- 0待支付 1成功 2失败
  pay_at      TEXT,
  extra       TEXT,                -- JSON 回调数据
  created_at  TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (member_id) REFERENCES member(id)
);

CREATE TABLE red_packet (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  code        TEXT UNIQUE NOT NULL,
  amount      REAL NOT NULL,
  total       INTEGER DEFAULT 1,
  per_amount  REAL,           -- 每个金额
  used        INTEGER DEFAULT 0,
  start_at    TEXT,
  end_at      TEXT,
  created_at  TEXT DEFAULT (datetime('now'))
, status INTEGER DEFAULT 1);

CREATE TABLE red_packet_claim_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    member_id INTEGER NOT NULL,
    packet_id INTEGER NOT NULL,
    code TEXT NOT NULL,
    amount REAL NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(member_id, packet_id)
  );

CREATE TABLE ring_battle (
      box_id INTEGER PRIMARY KEY,
      current_lord_member_id INTEGER,
      current_lord_pk INTEGER NOT NULL DEFAULT 0,
      current_lord_nickname TEXT,
      total_challenges INTEGER NOT NULL DEFAULT 0,
      total_wins INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'open',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

CREATE TABLE ring_challenge_record (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      box_id INTEGER NOT NULL,
      challenger_member_id INTEGER NOT NULL,
      challenger_pk INTEGER NOT NULL,
      lord_member_id INTEGER,
      lord_pk INTEGER,
      result TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

CREATE TABLE ring_event (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      box_id INTEGER NOT NULL,
      member_id INTEGER,
      event_type TEXT NOT NULL,
      pk_value INTEGER,
      opponent_member_id INTEGER,
      opponent_pk INTEGER,
      result TEXT,
      detail TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

CREATE TABLE risk_alert (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  type        TEXT NOT NULL,
  level       TEXT DEFAULT 'warning',  -- info/warning/critical
  member_id   INTEGER,
  content     TEXT,
  is_read     INTEGER DEFAULT 0,
  created_at  TEXT DEFAULT (datetime('now'))
, status INTEGER DEFAULT 1);

CREATE TABLE risk_settings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT UNIQUE,
  value TEXT
);

CREATE TABLE security_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  type        TEXT,            -- intercept/payment_risk/chargeback
  member_id   INTEGER,
  ip          TEXT,
  content     TEXT,
  created_at  TEXT DEFAULT (datetime('now'))
);

CREATE TABLE security_protect_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  type TEXT,
  reason TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE security_protect_settings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT UNIQUE,
  value TEXT
);

CREATE TABLE short_link (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  code        TEXT UNIQUE NOT NULL,
  target_url  TEXT NOT NULL,
  click_count INTEGER DEFAULT 0,
  created_at  TEXT DEFAULT (datetime('now'))
, status INTEGER DEFAULT 1);

CREATE TABLE sys_config (
  id    INTEGER PRIMARY KEY AUTOINCREMENT,
  key   TEXT UNIQUE NOT NULL,
  value TEXT,
  group_name TEXT DEFAULT 'general',
  label TEXT,
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE sys_reward (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  name      TEXT NOT NULL,
  type      TEXT,
  config    TEXT,            -- JSON
  status    INTEGER DEFAULT 1,
  start_at  TEXT,
  end_at    TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE system_bank (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  code TEXT,
  status INTEGER DEFAULT 1
);

CREATE TABLE task (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  type        TEXT,           -- daily/weekly/once
  reward_type TEXT,           -- integral/coupon/balance
  reward_val  REAL,
  action      TEXT,           -- login/recharge/draw/etc
  target_val  INTEGER DEFAULT 1,
  sort        INTEGER DEFAULT 0,
  status      INTEGER DEFAULT 1
);

CREATE TABLE tower_event (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      member_id INTEGER NOT NULL,
      box_id INTEGER NOT NULL,
      from_level INTEGER NOT NULL,
      to_level INTEGER NOT NULL,
      result TEXT NOT NULL,
      consecutive_up INTEGER NOT NULL DEFAULT 0,
      consecutive_down INTEGER NOT NULL DEFAULT 0,
      drop_safety_triggered INTEGER NOT NULL DEFAULT 0,
      hidden_prize_triggered INTEGER NOT NULL DEFAULT 0,
      reward_type TEXT,
      reward_id INTEGER,
      reward_qty INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

CREATE TABLE tower_level (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  box_id      INTEGER,
  level_no    INTEGER NOT NULL,
  reward_type TEXT,                     -- goods/integral/coupon
  reward_id   INTEGER,
  reward_qty  INTEGER DEFAULT 1,
  created_at  TEXT DEFAULT (datetime('now'))
, "blind_box_id" INTEGER, "prob_up" REAL DEFAULT 0, "prob_same" REAL DEFAULT 0, "prob_down" REAL DEFAULT 0, "desc_text" TEXT, "desc_en" TEXT, "desc_es" TEXT, "consecutive_up_bonus" INTEGER DEFAULT 0, "consecutive_up_threshold" INTEGER DEFAULT 0, "drop_safety_enabled" INTEGER DEFAULT 0, "drop_safety_count" INTEGER DEFAULT 0, "hidden_prize_goods_id" INTEGER DEFAULT 0, "hidden_prize_label" TEXT, "hidden_prize_label_en" TEXT, "hidden_prize_label_es" TEXT, "name" TEXT, "cover_image" TEXT, "updated_at" TEXT);

CREATE TABLE tower_levels (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  level INTEGER,
  name TEXT,
  pass_rate REAL DEFAULT 0,
  reward TEXT,
  status INTEGER DEFAULT 1,
  sort INTEGER DEFAULT 0
);

CREATE TABLE tower_member_progress (
      member_id INTEGER NOT NULL,
      box_id INTEGER NOT NULL,
      current_level INTEGER NOT NULL DEFAULT 1,
      best_level INTEGER NOT NULL DEFAULT 1,
      challenge_count INTEGER NOT NULL DEFAULT 0,
      consecutive_up INTEGER NOT NULL DEFAULT 0,
      consecutive_down INTEGER NOT NULL DEFAULT 0,
      total_wins INTEGER NOT NULL DEFAULT 0,
      total_losses INTEGER NOT NULL DEFAULT 0,
      last_result TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (member_id, box_id)
    );

CREATE TABLE tower_reward_record (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      member_id INTEGER NOT NULL,
      box_id INTEGER NOT NULL,
      level_no INTEGER NOT NULL,
      reward_type TEXT NOT NULL,
      reward_id INTEGER,
      reward_qty INTEGER NOT NULL DEFAULT 1,
      goods_id INTEGER,
      goods_name TEXT,
      status INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

CREATE TABLE upload_file (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  filename    TEXT NOT NULL,
  filepath    TEXT NOT NULL,
  mime        TEXT,
  size        INTEGER,
  uploader_id INTEGER,
  upload_type TEXT DEFAULT 'admin',
  created_at  TEXT DEFAULT (datetime('now'))
);

CREATE TABLE upload_files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  path TEXT,
  size INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE version_manager (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  version TEXT,
  changelog TEXT,
  force INTEGER DEFAULT 0,
  status INTEGER DEFAULT 1
);

CREATE TABLE version_migration_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    original_version_id INTEGER NOT NULL,
    new_version_id INTEGER NOT NULL,
    box_id INTEGER NOT NULL,
    old_version INTEGER NOT NULL,
    new_version INTEGER NOT NULL,
    snapshot_hash TEXT NOT NULL,
    migrated_at TEXT DEFAULT (datetime('now')),
    remark TEXT
  );

CREATE TABLE welfare_pool (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  threshold   REAL DEFAULT 0,
  current_val REAL DEFAULT 0,
  status      INTEGER DEFAULT 1
, "pool_name" TEXT, "pool_name_en" TEXT, "pool_name_es" TEXT, "cover" TEXT, "image" TEXT, "box_id" INTEGER, "daily_consumption" REAL DEFAULT 0, "desc_text" TEXT, "desc_en" TEXT, "desc_es" TEXT, "created_at" TEXT);

CREATE TABLE welfare_pool_event (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pool_id INTEGER NOT NULL,
      member_id INTEGER NOT NULL,
      event_type TEXT NOT NULL,
      num INTEGER,
      detail TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

CREATE TABLE welfare_pool_participant (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pool_id INTEGER NOT NULL,
      member_id INTEGER NOT NULL,
      num INTEGER NOT NULL DEFAULT 1,
      status INTEGER NOT NULL DEFAULT 0,
      prize_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(pool_id, member_id)
    );

CREATE TABLE welfare_room (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  type        TEXT DEFAULT 'public',
  password    TEXT,
  max_members INTEGER DEFAULT 10,
  status      INTEGER DEFAULT 1,
  created_by  INTEGER,
  created_at  TEXT DEFAULT (datetime('now'))
, description TEXT, draw_at TEXT, settled_at TEXT, settlement_policy TEXT);

CREATE TABLE welfare_room_gift(
  room_id INTEGER NOT NULL REFERENCES welfare_room(id),prize_id INTEGER NOT NULL REFERENCES prize_record(id),
  owner_id INTEGER NOT NULL REFERENCES member(id),winner_id INTEGER REFERENCES member(id),
  settled_at TEXT,PRIMARY KEY(room_id,prize_id));

CREATE TABLE welfare_room_goods (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id     INTEGER,
  goods_id    INTEGER,
  qty         INTEGER DEFAULT 1,
  FOREIGN KEY (room_id) REFERENCES welfare_room(id)
);

CREATE TABLE welfare_room_participant(
  room_id INTEGER NOT NULL REFERENCES welfare_room(id),member_id INTEGER NOT NULL REFERENCES member(id),
  joined_at TEXT NOT NULL DEFAULT(datetime('now')),PRIMARY KEY(room_id,member_id));

CREATE TABLE withdrawal (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id     INTEGER NOT NULL,
  amount        REAL NOT NULL,
  money_type    TEXT DEFAULT 'commission', -- commission/balance
  status        INTEGER DEFAULT 0,  -- 0待审核 1已打款 2已拒绝
  bank_id       INTEGER,
  note          TEXT,
  admin_note    TEXT,
  applied_at    TEXT DEFAULT (datetime('now')),
  handled_at    TEXT,
  FOREIGN KEY (member_id) REFERENCES member(id)
);

CREATE TABLE withdrawal_contract(
 withdrawal_id INTEGER PRIMARY KEY REFERENCES withdrawal(id),currency TEXT NOT NULL,
 amount_minor INTEGER NOT NULL,money_type TEXT NOT NULL,contract_version INTEGER NOT NULL DEFAULT 2);

-- ============ INDEXES (49) ============

CREATE UNIQUE INDEX idx_attr_outbox_event ON attribution_outbox(event_id);
CREATE INDEX idx_attr_outbox_order ON attribution_outbox(order_id);
CREATE INDEX idx_attr_outbox_status ON attribution_outbox(status, next_retry_at);
CREATE INDEX idx_bbg_boxid ON blind_box_goods(box_id);
CREATE INDEX idx_bbg_odds ON blind_box_goods(odds_id);
CREATE INDEX idx_commission_member ON commission_ledger(member_id, status);
CREATE INDEX idx_complaint_reason_cat ON complaint_reason(order_category, sort);
CREATE INDEX idx_ddp_state ON ddp_member_state(member_id, box_id);
CREATE INDEX idx_event_payment ON payment_event(payment_no);
CREATE INDEX idx_event_processed ON payment_event(processed);
CREATE INDEX idx_event_type ON payment_event(event_type);
CREATE INDEX idx_goods_aftersale_order ON goods_order_aftersale(order_id);
CREATE INDEX idx_goods_event_order ON goods_order_event(order_id);
CREATE INDEX idx_goods_refund_order ON goods_order_refund(order_id);
CREATE INDEX idx_idem_member ON idempotency_log(member_id, action);
CREATE INDEX idx_idem_request ON idempotency_log(request_id);
CREATE INDEX idx_lord_event_box ON lord_event(box_id);
CREATE INDEX idx_lord_holding_box ON lord_holding(box_id);
CREATE INDEX idx_lord_holding_member ON lord_holding(member_id);
CREATE INDEX idx_member_inviter ON member(inviter_id);
CREATE INDEX idx_member_level_sort ON member_level(sort);
CREATE INDEX idx_notif_outbox_status ON notification_outbox(status, next_retry_at);
CREATE INDEX idx_odds_item_box ON odds_item(box_id);
CREATE INDEX idx_odds_item_group ON odds_item(group_id);
CREATE INDEX idx_order_member ON blind_box_order(member_id);
CREATE UNIQUE INDEX idx_order_member_request ON blind_box_order(member_id, request_id)
      WHERE request_id IS NOT NULL;
CREATE INDEX idx_order_status ON blind_box_order(status);
CREATE INDEX idx_outbox_status ON notification_outbox(status, next_retry_at);
CREATE INDEX idx_payment_idem_key ON payment_idempotency(request_key);
CREATE INDEX idx_payment_idem_member ON payment_idempotency(member_id);
CREATE INDEX idx_payment_member ON payment_log(member_id);
CREATE INDEX idx_payment_order ON payment_log(order_no);
CREATE INDEX idx_payment_status ON payment_log(payment_status);
CREATE INDEX idx_prize_record_created ON prize_record(created_at);
CREATE INDEX idx_prize_record_member ON prize_record(member_id);
CREATE INDEX idx_prize_record_status ON prize_record(status);
CREATE INDEX idx_refund_member ON payment_refund(member_id);
CREATE INDEX idx_refund_payment ON payment_refund(payment_no);
CREATE INDEX idx_refund_status ON payment_refund(refund_status);
CREATE INDEX idx_ring_event_box ON ring_event(box_id);
CREATE INDEX idx_ring_record_box ON ring_challenge_record(box_id);
CREATE INDEX idx_tower_event_member ON tower_event(member_id, box_id);
CREATE INDEX idx_tower_progress_box ON tower_member_progress(box_id);
CREATE INDEX idx_tower_reward_member ON tower_reward_record(member_id, box_id);
CREATE INDEX idx_welfare_due ON welfare_room(status,draw_at);
CREATE INDEX idx_wp_event_pool ON welfare_pool_event(pool_id);
CREATE INDEX idx_wp_participant_member ON welfare_pool_participant(member_id);
CREATE INDEX idx_wp_participant_pool ON welfare_pool_participant(pool_id);
CREATE INDEX idx_xiang_box ON blind_box_xiang(blind_box_id, status);
