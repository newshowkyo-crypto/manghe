# MySQL 迁移评估报告

生成时间: 2026-11-08T11:53:46.483Z

## 1. 概述

### 源数据库
- 类型: sqlite
- 路径: E:\逆向\1\docs\evidence\r6-s01-20261108-162052\runtime.db
- 版本: 3.45.0

### 目标数据库
- 类型: mysql
- 版本: 8.0+
- 字符集: utf8mb4
- 排序规则: utf8mb4_unicode_ci

### 统计
- 表数量: 113
- 索引优化建议: 185
- 事务边界: 16

## 2. 表迁移详情

### admin
- 行数: 5
- 字段数: 8
- 索引数: 1
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_admin_created_at ON admin(created_at);
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_admin_status ON admin(status);

### admin_audit_log
- 行数: 1222
- 字段数: 10
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_admin_audit_log_created_at ON admin_audit_log(created_at);

### admin_log
- 行数: 2
- 字段数: 6
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_admin_log_created_at ON admin_log(created_at);

### advert
- 行数: 5
- 字段数: 23
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_advert_created_at ON advert(created_at);
- [MEDIUM] 时间字段 updated_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_advert_updated_at ON advert(updated_at);
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_advert_status ON advert(status);

### agreement
- 行数: 3
- 字段数: 14
- 索引数: 1
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 updated_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_agreement_updated_at ON agreement(updated_at);
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_agreement_created_at ON agreement(created_at);
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_agreement_status ON agreement(status);

### app_version
- 行数: 0
- 字段数: 7
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_app_version_created_at ON app_version(created_at);

### auth_group
- 行数: 4
- 字段数: 4
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_auth_group_status ON auth_group(status);

### blind_box
- 行数: 54
- 字段数: 58
- 索引数: 0
- 外键数: 1

**事务需求:**
- [HIGH] 库存相关表，需要防止超卖
  - 隔离级别: REPEATABLE READ
  - 事务边界: deduct_stock, restore_stock

**索引优化:**
- [HIGH] 外键字段 odds_group_id 缺少索引
  - SQL: CREATE INDEX idx_blind_box_odds_group_id ON blind_box(odds_group_id);
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_blind_box_created_at ON blind_box(created_at);
- [MEDIUM] 时间字段 updated_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_blind_box_updated_at ON blind_box(updated_at);
- [MEDIUM] 时间字段 create_time 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_blind_box_create_time ON blind_box(create_time);
- [MEDIUM] 时间字段 update_time 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_blind_box_update_time ON blind_box(update_time);
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_blind_box_status ON blind_box(status);

### blind_box_buy
- 行数: 3
- 字段数: 8
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_blind_box_buy_created_at ON blind_box_buy(created_at);
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_blind_box_buy_status ON blind_box_buy(status);

### blind_box_goods
- 行数: 518
- 字段数: 40
- 索引数: 2
- 外键数: 1

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_blind_box_goods_created_at ON blind_box_goods(created_at);
- [MEDIUM] 时间字段 create_time 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_blind_box_goods_create_time ON blind_box_goods(create_time);
- [MEDIUM] 时间字段 update_time 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_blind_box_goods_update_time ON blind_box_goods(update_time);
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_blind_box_goods_status ON blind_box_goods(status);

### blind_box_lord_record
- 行数: 2
- 字段数: 5
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_blind_box_lord_record_created_at ON blind_box_lord_record(created_at);

### blind_box_match_guarantee_goods
- 行数: 3
- 字段数: 5
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_blind_box_match_guarantee_goods_status ON blind_box_match_guarantee_goods(status);

### blind_box_match_probability
- 行数: 2
- 字段数: 4
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_blind_box_match_probability_status ON blind_box_match_probability(status);

### blind_box_match_win_record
- 行数: 2
- 字段数: 5
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_blind_box_match_win_record_created_at ON blind_box_match_win_record(created_at);

### blind_box_order
- 行数: 3353
- 字段数: 16
- 索引数: 4
- 外键数: 2

**事务需求:**
- [HIGH] 订单相关表，需要事务保证一致性
  - 隔离级别: REPEATABLE READ
  - 事务边界: create_order, pay_order, ship_order, receive_order

**索引优化:**
- [HIGH] 外键字段 box_id 缺少索引
  - SQL: CREATE INDEX idx_blind_box_order_box_id ON blind_box_order(box_id);
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_blind_box_order_created_at ON blind_box_order(created_at);

### buy_plan
- 行数: 0
- 字段数: 7
- 索引数: 0
- 外键数: 1

**索引优化:**
- [HIGH] 外键字段 box_id 缺少索引
  - SQL: CREATE INDEX idx_buy_plan_box_id ON buy_plan(box_id);

### card
- 行数: 3
- 字段数: 8
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_card_status ON card(status);

### cdkey
- 行数: 3
- 字段数: 9
- 索引数: 1
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_cdkey_created_at ON cdkey(created_at);

### complaint
- 行数: 3
- 字段数: 10
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_complaint_created_at ON complaint(created_at);
- [MEDIUM] 时间字段 updated_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_complaint_updated_at ON complaint(updated_at);
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_complaint_status ON complaint(status);

### complaint_reason
- 行数: 4
- 字段数: 9
- 索引数: 1
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_complaint_reason_created_at ON complaint_reason(created_at);
- [MEDIUM] 时间字段 updated_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_complaint_reason_updated_at ON complaint_reason(updated_at);
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_complaint_reason_status ON complaint_reason(status);

### compliance_region
- 行数: 5
- 字段数: 7
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_compliance_region_created_at ON compliance_region(created_at);
- [MEDIUM] 时间字段 updated_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_compliance_region_updated_at ON compliance_region(updated_at);
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_compliance_region_status ON compliance_region(status);

### config_admin_safe
- 行数: 3
- 字段数: 7
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_config_admin_safe_created_at ON config_admin_safe(created_at);
- [MEDIUM] 时间字段 updated_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_config_admin_safe_updated_at ON config_admin_safe(updated_at);

### config_base
- 行数: 5
- 字段数: 7
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_config_base_created_at ON config_base(created_at);
- [MEDIUM] 时间字段 updated_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_config_base_updated_at ON config_base(updated_at);

### config_canshu
- 行数: 3
- 字段数: 7
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_config_canshu_created_at ON config_canshu(created_at);
- [MEDIUM] 时间字段 updated_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_config_canshu_updated_at ON config_canshu(updated_at);

### config_email
- 行数: 4
- 字段数: 7
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_config_email_created_at ON config_email(created_at);
- [MEDIUM] 时间字段 updated_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_config_email_updated_at ON config_email(updated_at);

### config_fenxiao
- 行数: 4
- 字段数: 7
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_config_fenxiao_created_at ON config_fenxiao(created_at);
- [MEDIUM] 时间字段 updated_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_config_fenxiao_updated_at ON config_fenxiao(updated_at);

### config_freight
- 行数: 5
- 字段数: 5
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_config_freight_created_at ON config_freight(created_at);
- [MEDIUM] 时间字段 updated_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_config_freight_updated_at ON config_freight(updated_at);

### config_maintenance
- 行数: 1
- 字段数: 5
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_config_maintenance_created_at ON config_maintenance(created_at);
- [MEDIUM] 时间字段 updated_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_config_maintenance_updated_at ON config_maintenance(updated_at);

### config_overseas
- 行数: 0
- 字段数: 7
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_config_overseas_created_at ON config_overseas(created_at);
- [MEDIUM] 时间字段 updated_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_config_overseas_updated_at ON config_overseas(updated_at);

### config_qiandao
- 行数: 7
- 字段数: 5
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_config_qiandao_created_at ON config_qiandao(created_at);
- [MEDIUM] 时间字段 updated_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_config_qiandao_updated_at ON config_qiandao(updated_at);

### config_recharge
- 行数: 4
- 字段数: 6
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_config_recharge_created_at ON config_recharge(created_at);
- [MEDIUM] 时间字段 updated_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_config_recharge_updated_at ON config_recharge(updated_at);

### config_short_link
- 行数: 2
- 字段数: 7
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_config_short_link_created_at ON config_short_link(created_at);
- [MEDIUM] 时间字段 updated_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_config_short_link_updated_at ON config_short_link(updated_at);

### config_transfer
- 行数: 3
- 字段数: 7
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_config_transfer_created_at ON config_transfer(created_at);
- [MEDIUM] 时间字段 updated_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_config_transfer_updated_at ON config_transfer(updated_at);

### config_upload
- 行数: 3
- 字段数: 7
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_config_upload_created_at ON config_upload(created_at);
- [MEDIUM] 时间字段 updated_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_config_upload_updated_at ON config_upload(updated_at);

### config_website
- 行数: 0
- 字段数: 7
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_config_website_created_at ON config_website(created_at);
- [MEDIUM] 时间字段 updated_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_config_website_updated_at ON config_website(updated_at);

### consumption_level
- 行数: 4
- 字段数: 5
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_consumption_level_status ON consumption_level(status);

### cooperation
- 行数: 0
- 字段数: 7
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_cooperation_created_at ON cooperation(created_at);
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_cooperation_status ON cooperation(status);

### cooperation_apply
- 行数: 3
- 字段数: 5
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_cooperation_apply_created_at ON cooperation_apply(created_at);
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_cooperation_apply_status ON cooperation_apply(status);

### country_currency
- 行数: 4
- 字段数: 5
- 索引数: 0
- 外键数: 1

**索引优化:**
- [HIGH] 外键字段 currency_id 缺少索引
  - SQL: CREATE INDEX idx_country_currency_currency_id ON country_currency(currency_id);
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_country_currency_status ON country_currency(status);

### coupon
- 行数: 3
- 字段数: 5
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_coupon_status ON coupon(status);

### coupon_integral
- 行数: 3
- 字段数: 4
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_coupon_integral_status ON coupon_integral(status);

### coupon_shop
- 行数: 3
- 字段数: 5
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_coupon_shop_status ON coupon_shop(status);

### coupon_template
- 行数: 3
- 字段数: 13
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_coupon_template_created_at ON coupon_template(created_at);
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_coupon_template_status ON coupon_template(status);

### currency
- 行数: 3
- 字段数: 6
- 索引数: 1
- 外键数: 0

**索引优化:**
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_currency_status ON currency(status);

### currency_rate
- 行数: 0
- 字段数: 5
- 索引数: 1
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 updated_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_currency_rate_updated_at ON currency_rate(updated_at);

### ddp_guarantee_goods
- 行数: 0
- 字段数: 4
- 索引数: 0
- 外键数: 0

### ddp_probability
- 行数: 0
- 字段数: 4
- 索引数: 0
- 外键数: 1

**索引优化:**
- [HIGH] 外键字段 box_id 缺少索引
  - SQL: CREATE INDEX idx_ddp_probability_box_id ON ddp_probability(box_id);
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_ddp_probability_status ON ddp_probability(status);

### ddp_record
- 行数: 0
- 字段数: 6
- 索引数: 0
- 外键数: 1

**索引优化:**
- [HIGH] 外键字段 member_id 缺少索引
  - SQL: CREATE INDEX idx_ddp_record_member_id ON ddp_record(member_id);
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_ddp_record_created_at ON ddp_record(created_at);

### draw_audit
- 行数: 12
- 字段数: 6
- 索引数: 0
- 外键数: 0

**事务需求:**
- [CRITICAL] 抽奖相关表，必须保证概率和库存一致性
  - 隔离级别: SERIALIZABLE
  - 事务边界: draw, redraw

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_draw_audit_created_at ON draw_audit(created_at);

### exchange_rate
- 行数: 4
- 字段数: 4
- 索引数: 0
- 外键数: 0

### front_button
- 行数: 131
- 字段数: 16
- 索引数: 1
- 外键数: 0

**索引优化:**
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_front_button_status ON front_button(status);

### goods
- 行数: 13
- 字段数: 19
- 索引数: 0
- 外键数: 1

**事务需求:**
- [HIGH] 库存相关表，需要防止超卖
  - 隔离级别: REPEATABLE READ
  - 事务边界: deduct_stock, restore_stock

**索引优化:**
- [HIGH] 外键字段 category_id 缺少索引
  - SQL: CREATE INDEX idx_goods_category_id ON goods(category_id);
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_goods_created_at ON goods(created_at);
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_goods_status ON goods(status);

### goods_category
- 行数: 8
- 字段数: 9
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_goods_category_status ON goods_category(status);

### goods_menu
- 行数: 4
- 字段数: 5
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_goods_menu_status ON goods_menu(status);

### goods_order
- 行数: 5
- 字段数: 11
- 索引数: 1
- 外键数: 1

**事务需求:**
- [HIGH] 订单相关表，需要事务保证一致性
  - 隔离级别: REPEATABLE READ
  - 事务边界: create_order, pay_order, ship_order, receive_order

**索引优化:**
- [HIGH] 外键字段 member_id 缺少索引
  - SQL: CREATE INDEX idx_goods_order_member_id ON goods_order(member_id);
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_goods_order_created_at ON goods_order(created_at);
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_goods_order_status ON goods_order(status);

### idempotency_log
- 行数: 6332
- 字段数: 7
- 索引数: 3
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_idempotency_log_created_at ON idempotency_log(created_at);

### integral_goods
- 行数: 0
- 字段数: 9
- 索引数: 0
- 外键数: 0

**事务需求:**
- [HIGH] 库存相关表，需要防止超卖
  - 隔离级别: REPEATABLE READ
  - 事务边界: deduct_stock, restore_stock

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_integral_goods_created_at ON integral_goods(created_at);
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_integral_goods_status ON integral_goods(status);

### integral_goods_category
- 行数: 0
- 字段数: 4
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_integral_goods_category_status ON integral_goods_category(status);

### integral_points_goods
- 行数: 3
- 字段数: 5
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_integral_points_goods_status ON integral_points_goods(status);

### integral_points_goods_category
- 行数: 3
- 字段数: 4
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_integral_points_goods_category_status ON integral_points_goods_category(status);

### lord_record
- 行数: 0
- 字段数: 5
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_lord_record_created_at ON lord_record(created_at);

### member
- 行数: 7
- 字段数: 27
- 索引数: 4
- 外键数: 1

**事务需求:**
- [CRITICAL] 资金相关表，必须保证 ACID 事务
  - 隔离级别: SERIALIZABLE
  - 事务边界: recharge, withdraw, payment, refund

**索引优化:**
- [HIGH] 外键字段 inviter_id 缺少索引
  - SQL: CREATE INDEX idx_member_inviter_id ON member(inviter_id);
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_member_created_at ON member(created_at);
- [MEDIUM] 时间字段 updated_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_member_updated_at ON member(updated_at);
- [MEDIUM] 时间字段 last_login_time 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_member_last_login_time ON member(last_login_time);
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_member_status ON member(status);

### member_address
- 行数: 6
- 字段数: 12
- 索引数: 0
- 外键数: 1

**索引优化:**
- [HIGH] 外键字段 member_id 缺少索引
  - SQL: CREATE INDEX idx_member_address_member_id ON member_address(member_id);
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_member_address_created_at ON member_address(created_at);

### member_bank
- 行数: 2
- 字段数: 9
- 索引数: 0
- 外键数: 1

**索引优化:**
- [HIGH] 外键字段 member_id 缺少索引
  - SQL: CREATE INDEX idx_member_bank_member_id ON member_bank(member_id);
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_member_bank_created_at ON member_bank(created_at);

### member_card
- 行数: 2
- 字段数: 7
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_member_card_status ON member_card(status);

### member_consumption_level
- 行数: 0
- 字段数: 6
- 索引数: 0
- 外键数: 0

### member_coupon
- 行数: 6
- 字段数: 7
- 索引数: 0
- 外键数: 2

**索引优化:**
- [HIGH] 外键字段 template_id 缺少索引
  - SQL: CREATE INDEX idx_member_coupon_template_id ON member_coupon(template_id);
- [HIGH] 外键字段 member_id 缺少索引
  - SQL: CREATE INDEX idx_member_coupon_member_id ON member_coupon(member_id);
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_member_coupon_status ON member_coupon(status);

### member_level
- 行数: 4
- 字段数: 9
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_member_level_created_at ON member_level(created_at);
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_member_level_status ON member_level(status);

### member_qiandao_log
- 行数: 1
- 字段数: 6
- 索引数: 1
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_member_qiandao_log_created_at ON member_qiandao_log(created_at);

### member_tag
- 行数: 4
- 字段数: 5
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_member_tag_status ON member_tag(status);

### member_tag_rel
- 行数: 0
- 字段数: 2
- 索引数: 1
- 外键数: 0

### money_log
- 行数: 3363
- 字段数: 9
- 索引数: 0
- 外键数: 1

**事务需求:**
- [CRITICAL] 资金相关表，必须保证 ACID 事务
  - 隔离级别: SERIALIZABLE
  - 事务边界: recharge, withdraw, payment, refund

**索引优化:**
- [HIGH] 外键字段 member_id 缺少索引
  - SQL: CREATE INDEX idx_money_log_member_id ON money_log(member_id);
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_money_log_created_at ON money_log(created_at);

### newer_present
- 行数: 3
- 字段数: 4
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_newer_present_status ON newer_present(status);

### news
- 行数: 3
- 字段数: 8
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_news_created_at ON news(created_at);
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_news_status ON news(status);

### news_category
- 行数: 3
- 字段数: 4
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_news_category_status ON news_category(status);

### notice
- 行数: 3
- 字段数: 8
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_notice_created_at ON notice(created_at);
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_notice_status ON notice(status);

### odds_group
- 行数: 12
- 字段数: 10
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_odds_group_created_at ON odds_group(created_at);
- [MEDIUM] 时间字段 update_time 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_odds_group_update_time ON odds_group(update_time);
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_odds_group_status ON odds_group(status);

### odds_item
- 行数: 76
- 字段数: 19
- 索引数: 2
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 update_time 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_odds_item_update_time ON odds_item(update_time);
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_odds_item_created_at ON odds_item(created_at);
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_odds_item_status ON odds_item(status);

### payment_chargeback_log
- 行数: 1
- 字段数: 4
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_payment_chargeback_log_created_at ON payment_chargeback_log(created_at);

### payment_event
- 行数: 0
- 字段数: 9
- 索引数: 4
- 外键数: 0

**事务需求:**
- [CRITICAL] 资金相关表，必须保证 ACID 事务
  - 隔离级别: SERIALIZABLE
  - 事务边界: recharge, withdraw, payment, refund

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_payment_event_created_at ON payment_event(created_at);

### payment_idempotency
- 行数: 0
- 字段数: 7
- 索引数: 3
- 外键数: 0

**事务需求:**
- [CRITICAL] 资金相关表，必须保证 ACID 事务
  - 隔离级别: SERIALIZABLE
  - 事务边界: recharge, withdraw, payment, refund

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_payment_idempotency_created_at ON payment_idempotency(created_at);

### payment_log
- 行数: 2
- 字段数: 14
- 索引数: 4
- 外键数: 0

**事务需求:**
- [CRITICAL] 资金相关表，必须保证 ACID 事务
  - 隔离级别: SERIALIZABLE
  - 事务边界: recharge, withdraw, payment, refund

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_payment_log_created_at ON payment_log(created_at);
- [MEDIUM] 时间字段 updated_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_payment_log_updated_at ON payment_log(updated_at);

### payment_refund
- 行数: 0
- 字段数: 13
- 索引数: 4
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_payment_refund_created_at ON payment_refund(created_at);
- [MEDIUM] 时间字段 updated_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_payment_refund_updated_at ON payment_refund(updated_at);

### payment_risk_log
- 行数: 2
- 字段数: 4
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_payment_risk_log_created_at ON payment_risk_log(created_at);

### popularize_log
- 行数: 3
- 字段数: 5
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_popularize_log_created_at ON popularize_log(created_at);

### prize_give_log
- 行数: 1
- 字段数: 6
- 索引数: 0
- 外键数: 3

**索引优化:**
- [HIGH] 外键字段 prize_id 缺少索引
  - SQL: CREATE INDEX idx_prize_give_log_prize_id ON prize_give_log(prize_id);
- [HIGH] 外键字段 to_uid 缺少索引
  - SQL: CREATE INDEX idx_prize_give_log_to_uid ON prize_give_log(to_uid);
- [HIGH] 外键字段 from_uid 缺少索引
  - SQL: CREATE INDEX idx_prize_give_log_from_uid ON prize_give_log(from_uid);
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_prize_give_log_created_at ON prize_give_log(created_at);

### prize_record
- 行数: 3112
- 字段数: 22
- 索引数: 0
- 外键数: 1

**事务需求:**
- [HIGH] 订单相关表，需要事务保证一致性
  - 隔离级别: REPEATABLE READ
  - 事务边界: create_order, pay_order, ship_order, receive_order
- [CRITICAL] 抽奖相关表，必须保证概率和库存一致性
  - 隔离级别: SERIALIZABLE
  - 事务边界: draw, redraw

**索引优化:**
- [HIGH] 外键字段 member_id 缺少索引
  - SQL: CREATE INDEX idx_prize_record_member_id ON prize_record(member_id);
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_prize_record_created_at ON prize_record(created_at);
- [MEDIUM] 时间字段 updated_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_prize_record_updated_at ON prize_record(updated_at);
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_prize_record_status ON prize_record(status);

### probability_version
- 行数: 21
- 字段数: 14
- 索引数: 1
- 外键数: 1

**事务需求:**
- [CRITICAL] 抽奖相关表，必须保证概率和库存一致性
  - 隔离级别: SERIALIZABLE
  - 事务边界: draw, redraw

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_probability_version_created_at ON probability_version(created_at);
- [MEDIUM] 时间字段 effective_time 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_probability_version_effective_time ON probability_version(effective_time);

### qiandao_log
- 行数: 3
- 字段数: 5
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_qiandao_log_created_at ON qiandao_log(created_at);

### rank_info
- 行数: 3
- 字段数: 5
- 索引数: 0
- 外键数: 0

### rank_prize_log
- 行数: 3
- 字段数: 6
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_rank_prize_log_created_at ON rank_prize_log(created_at);

### recharge_order
- 行数: 3
- 字段数: 10
- 索引数: 1
- 外键数: 1

**事务需求:**
- [CRITICAL] 资金相关表，必须保证 ACID 事务
  - 隔离级别: SERIALIZABLE
  - 事务边界: recharge, withdraw, payment, refund

**索引优化:**
- [HIGH] 外键字段 member_id 缺少索引
  - SQL: CREATE INDEX idx_recharge_order_member_id ON recharge_order(member_id);
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_recharge_order_created_at ON recharge_order(created_at);

### red_packet
- 行数: 2
- 字段数: 10
- 索引数: 1
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_red_packet_created_at ON red_packet(created_at);
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_red_packet_status ON red_packet(status);

### risk_alert
- 行数: 3
- 字段数: 8
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_risk_alert_created_at ON risk_alert(created_at);
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_risk_alert_status ON risk_alert(status);

### risk_settings
- 行数: 3
- 字段数: 3
- 索引数: 1
- 外键数: 0

### security_log
- 行数: 0
- 字段数: 6
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_security_log_created_at ON security_log(created_at);

### security_protect_log
- 行数: 2
- 字段数: 5
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_security_protect_log_created_at ON security_protect_log(created_at);

### security_protect_settings
- 行数: 0
- 字段数: 3
- 索引数: 1
- 外键数: 0

### short_link
- 行数: 3
- 字段数: 6
- 索引数: 1
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_short_link_created_at ON short_link(created_at);
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_short_link_status ON short_link(status);

### sys_config
- 行数: 219
- 字段数: 6
- 索引数: 1
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 updated_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_sys_config_updated_at ON sys_config(updated_at);

### sys_reward
- 行数: 3
- 字段数: 8
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_sys_reward_created_at ON sys_reward(created_at);
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_sys_reward_status ON sys_reward(status);

### system_bank
- 行数: 4
- 字段数: 4
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_system_bank_status ON system_bank(status);

### task
- 行数: 3
- 字段数: 9
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_task_status ON task(status);

### tower_level
- 行数: 9
- 字段数: 25
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_tower_level_created_at ON tower_level(created_at);
- [MEDIUM] 时间字段 updated_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_tower_level_updated_at ON tower_level(updated_at);

### tower_levels
- 行数: 5
- 字段数: 7
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_tower_levels_status ON tower_levels(status);

### upload_file
- 行数: 1
- 字段数: 8
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_upload_file_created_at ON upload_file(created_at);

### upload_files
- 行数: 3
- 字段数: 5
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_upload_files_created_at ON upload_files(created_at);

### version_manager
- 行数: 3
- 字段数: 5
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_version_manager_status ON version_manager(status);

### version_migration_log
- 行数: 6
- 字段数: 9
- 索引数: 0
- 外键数: 0

### welfare_pool
- 行数: 3
- 字段数: 16
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_welfare_pool_created_at ON welfare_pool(created_at);
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_welfare_pool_status ON welfare_pool(status);

### welfare_room
- 行数: 2
- 字段数: 8
- 索引数: 0
- 外键数: 0

**索引优化:**
- [MEDIUM] 时间字段 created_at 缺少索引，影响查询性能
  - SQL: CREATE INDEX idx_welfare_room_created_at ON welfare_room(created_at);
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_welfare_room_status ON welfare_room(status);

### welfare_room_goods
- 行数: 3
- 字段数: 4
- 索引数: 0
- 外键数: 1

**索引优化:**
- [HIGH] 外键字段 room_id 缺少索引
  - SQL: CREATE INDEX idx_welfare_room_goods_room_id ON welfare_room_goods(room_id);

### withdrawal
- 行数: 8
- 字段数: 10
- 索引数: 0
- 外键数: 1

**事务需求:**
- [CRITICAL] 资金相关表，必须保证 ACID 事务
  - 隔离级别: SERIALIZABLE
  - 事务边界: recharge, withdraw, payment, refund

**索引优化:**
- [HIGH] 外键字段 member_id 缺少索引
  - SQL: CREATE INDEX idx_withdrawal_member_id ON withdrawal(member_id);
- [MEDIUM] 状态字段 status 缺少索引，影响过滤性能
  - SQL: CREATE INDEX idx_withdrawal_status ON withdrawal(status);

## 3. 风险评估

### 3.1 数据一致性风险
- 资金相关表: 需要严格的事务保证
- 订单相关表: 需要防止重复和状态不一致
- 库存相关表: 需要防止超卖
- 抽奖相关表: 需要保证概率和库存一致性

### 3.2 性能风险
- 索引优化: 185 个建议
- 大表迁移: 需要评估迁移时间
- 锁表风险: 在线迁移需要考虑锁表影响

### 3.3 兼容性风险
- 数据类型映射: SQLite 和 MySQL 类型差异
- 函数差异: 日期函数、字符串函数等
- 排序规则: 需要确保字符集和排序规则一致

## 4. 迁移建议

### 4.1 迁移前准备
1. 完整备份 SQLite 数据库
2. 在测试环境验证迁移脚本
3. 评估迁移时间和锁表影响
4. 准备回滚方案

### 4.2 迁移步骤
1. 创建 MySQL 数据库和用户
2. 执行迁移脚本创建表结构
3. 迁移数据（使用批量插入）
4. 创建索引和外键
5. 验证数据完整性
6. 切换应用连接

### 4.3 迁移后验证
1. 验证表数量和数据行数
2. 验证关键查询性能
3. 验证事务行为
4. 验证应用功能

### 4.4 回滚方案
1. 保留 SQLite 数据库备份
2. 准备回滚脚本
3. 验证回滚流程

## 5. 注意事项

- 本评估仅生成迁移脚本，不执行实际迁移
- 迁移前请在测试环境充分验证
- 生产环境迁移需要停机维护窗口
- 建议分批迁移，先迁移非关键表

## 6. 生成的文件

- `mysql-migration.sql`: MySQL 迁移脚本
- `mysql-rollback.sql`: 回滚脚本
- `migration-evaluation.json`: 详细评估数据（JSON格式）
- `migration-evaluation-report.md`: 本报告

