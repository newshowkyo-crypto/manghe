-- R5-P1-06: 后台剩余 8 项字段差异修复
-- 为以下表添加缺失的字段：
-- 1. currency: sort
-- 2. country_currency: status
-- 3. member_level: status
-- 4. member_tag: status
-- 5. notice: status
-- 6. red_packet: status
-- 7. short_link: status
-- 8. risk_alert: status

-- 1. currency 表添加 sort 字段
ALTER TABLE currency ADD COLUMN sort INTEGER DEFAULT 0;

-- 2. country_currency 表添加 status 字段
ALTER TABLE country_currency ADD COLUMN status INTEGER DEFAULT 1;

-- 3. member_level 表添加 status 字段
ALTER TABLE member_level ADD COLUMN status INTEGER DEFAULT 1;

-- 4. member_tag 表添加 status 字段
ALTER TABLE member_tag ADD COLUMN status INTEGER DEFAULT 1;

-- 5. notice 表添加 status 字段
ALTER TABLE notice ADD COLUMN status INTEGER DEFAULT 1;

-- 6. red_packet 表添加 status 字段
ALTER TABLE red_packet ADD COLUMN status INTEGER DEFAULT 1;

-- 7. short_link 表添加 status 字段
ALTER TABLE short_link ADD COLUMN status INTEGER DEFAULT 1;

-- 8. risk_alert 表添加 status 字段
ALTER TABLE risk_alert ADD COLUMN status INTEGER DEFAULT 1;
