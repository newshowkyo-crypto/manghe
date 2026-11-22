-- R11 迁移回滚脚本
-- 用于回滚 001_initial.sql 和 002_mysql.sql 的变更

-- 注意：此脚本用于回滚到迁移前状态
-- 执行前请确保已备份数据

-- 回滚 001_initial.sql
DROP TABLE IF EXISTS prize_record;
DROP TABLE IF EXISTS blind_box_order;
DROP TABLE IF EXISTS blind_box;
DROP TABLE IF EXISTS member;

-- 回滚 002_mysql.sql
DROP TABLE IF EXISTS blind_box_order_mysql;
DROP TABLE IF EXISTS member_mysql;

-- 回滚 027_cashout_response（代付回执列）
ALTER TABLE cashout DROP COLUMN response;

-- 回滚 026_attribution_ad_platform（归因编排：投放平台参数 4 列）
ALTER TABLE attribution DROP COLUMN pixel_id;
ALTER TABLE attribution DROP COLUMN ad_type;
ALTER TABLE attribution DROP COLUMN random_click;
ALTER TABLE attribution DROP COLUMN callback_url;

-- 回滚 025_mxpay_reminded_at（L08：OXXO 挽留提醒标记列）
ALTER TABLE mxpay_order DROP COLUMN reminded_at;

-- 回滚完成
