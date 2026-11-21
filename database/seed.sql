-- 测试数据种子脚本
-- 运行方式: node seed.js

USE v6max;

-- 概率分组
INSERT INTO odds_group (id, name, desc_text, status) VALUES
  (1, '默认概率组', '标准盲盒概率配置', 1),
  (2, '一番赏概率组', '一番赏专用', 1),
  (3, '对对碰概率组', '对对碰专用', 1);

-- 概率版本
INSERT INTO probability_version (id, odds_group_id, version_code, snapshot_hash, snapshot_data, rate_sum, is_active) VALUES
  (1, 1, 'v1.0', 'a1b2c3d4e5f6', '[{"goods_id":1,"rate":30},{"goods_id":2,"rate":25},{"goods_id":3,"rate":20},{"goods_id":4,"rate":15},{"goods_id":5,"rate":10}]', 100, 1),
  (2, 2, 'v1.0', 'b2c3d4e5f6a1', '[{"goods_id":6,"rate":40},{"goods_id":7,"rate":30},{"goods_id":8,"rate":20},{"goods_id":9,"rate":10}]', 100, 1),
  (3, 3, 'v1.0', 'c3d4e5f6a1b2', '[{"goods_id":10,"rate":50},{"goods_id":11,"rate":50}]', 100, 1);

-- 盲盒
INSERT INTO blind_box (id, name, cover_image, desc_text, box_type, price, original_price, odds_group_id, stock, sales_count, status, sort, is_hot, is_new) VALUES
  (1, '神秘动漫盲盒', '', '精选热门动漫周边', 'normal', 39.00, 59.00, 1, -1, 0, 1, 100, 1, 1),
  (2, 'SSR限定手办盒', '', '高概率出SSR', 'normal', 89.00, 129.00, 1, -1, 0, 1, 99, 1, 0),
  (3, '一番赏·星际迷航', '', '一番赏系列', 'yfs', 129.00, 199.00, 2, -1, 0, 1, 98, 0, 1),
  (4, '对对碰·夏日祭', '', '对对碰玩法', 'ddp', 59.00, 79.00, 3, -1, 0, 1, 97, 0, 0),
  (5, '福袋·新春限定', '', '新春福袋', 'luckyBag', 19.90, 39.90, 1, -1, 0, 1, 96, 0, 1);

-- 盲盒商品（奖品）
INSERT INTO blind_box_goods (id, box_id, goods_name, goods_image, goods_level, rate, demo_rate, star_rate, stock, prize_value, sort, is_guarantee, status) VALUES
  -- 盲盒1的奖品
  (1, 1, '动漫钥匙扣', '', 'N', 30, 30, 30, -1, 5, 100, 0, 1),
  (2, 1, '动漫徽章套装', '', 'R', 25, 25, 25, -1, 15, 90, 0, 1),
  (3, 1, '亚克力立牌', '', 'R', 20, 20, 20, -1, 25, 80, 0, 1),
  (4, 1, '毛绒挂件', '', 'SR', 15, 15, 15, -1, 45, 70, 0, 1),
  (5, 1, '限量手办', '', 'SSR', 10, 10, 10, -1, 120, 60, 1, 1),
  -- 盲盒2的奖品
  (6, 2, '普通手办', '', 'R', 40, 40, 40, -1, 30, 100, 0, 1),
  (7, 2, '精装手办', '', 'SR', 30, 30, 30, -1, 80, 90, 0, 1),
  (8, 2, '限定手办', '', 'SSR', 20, 20, 20, -1, 150, 80, 0, 1),
  (9, 2, '金色传说手办', '', 'SSR', 10, 10, 10, -1, 500, 70, 1, 1),
  -- 盲盒3的奖品（一番赏）
  (10, 3, '一番赏C赏', '', 'R', 50, 50, 50, -1, 20, 100, 0, 1),
  (11, 3, '一番赏B赏', '', 'SR', 50, 50, 50, -1, 60, 90, 0, 1);

-- 购买方案
INSERT INTO buy_plan (id, box_id, name, count, price, discount, sort) VALUES
  (1, 1, '单抽', 1, 39.00, 1.0, 100),
  (2, 1, '十连抽', 10, 351.00, 0.9, 90),
  (3, 2, '单抽', 1, 89.00, 1.0, 100),
  (4, 2, '五连抽', 5, 400.00, 0.9, 90),
  (5, 3, '一番赏全套', 1, 129.00, 1.0, 100);

-- 商品分类
INSERT INTO goods_category (id, name, icon, sort, status, parent_id) VALUES
  (1, '手办', '', 100, 1, 0),
  (2, '周边', '', 90, 1, 0),
  (3, '服饰', '', 80, 1, 0);

-- 商城商品
INSERT INTO goods (id, category_id, name, cover, images, price, original_price, stock, sales, desc_text, status, sort) VALUES
  (1, 1, '初音未来手办', '', '[]', 199.00, 299.00, 50, 10, '正版初音未来手办', 1, 100),
  (2, 2, '动漫马克杯', '', '[]', 49.00, 69.00, 100, 25, '动漫主题马克杯', 1, 90),
  (3, 3, '动漫T恤', '', '[]', 89.00, 129.00, 30, 5, '限量动漫T恤', 1, 80);

-- 给第一个用户充值余额（方便测试）
UPDATE member SET balance = 10000 WHERE id = 1;
