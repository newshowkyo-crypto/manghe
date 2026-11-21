// seed.js — 初始化测试数据
const path = require('path');
const Database = require('better-sqlite3');

const dbPath = path.resolve(__dirname, '../database/v6max.db');
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

console.log('Seeding test data...');

// 概率分组
db.prepare('INSERT OR IGNORE INTO odds_group (id, name, desc_text, status) VALUES (?,?,?,?)').run(1, '默认概率组', '标准盲盒概率配置', 1);
db.prepare('INSERT OR IGNORE INTO odds_group (id, name, desc_text, status) VALUES (?,?,?,?)').run(2, '一番赏概率组', '一番赏专用', 1);
db.prepare('INSERT OR IGNORE INTO odds_group (id, name, desc_text, status) VALUES (?,?,?,?)').run(3, '对对碰概率组', '对对碰专用', 1);

// 概率版本
const crypto = require('crypto');
function makeVersion(groupId, versionCode, items) {
  const snapshotData = JSON.stringify(items);
  const hash = crypto.createHash('sha256').update(snapshotData).digest('hex');
  db.prepare(`INSERT OR IGNORE INTO probability_version 
    (odds_group_id, version_code, snapshot_hash, snapshot_data, rate_sum, is_active) 
    VALUES (?,?,?,?,?,?)`).run(groupId, versionCode, hash, snapshotData, 100, 1);
  return db.prepare('SELECT id FROM probability_version WHERE odds_group_id=? AND version_code=?').get(groupId, versionCode).id;
}

const v1 = makeVersion(1, 'v1.0', [
  {goods_id:1,rate:30},{goods_id:2,rate:25},{goods_id:3,rate:20},{goods_id:4,rate:15},{goods_id:5,rate:10}
]);
const v2 = makeVersion(2, 'v1.0', [
  {goods_id:6,rate:40},{goods_id:7,rate:30},{goods_id:8,rate:20},{goods_id:9,rate:10}
]);
const v3 = makeVersion(3, 'v1.0', [
  {goods_id:10,rate:50},{goods_id:11,rate:50}
]);

// 盲盒
const boxes = [
  [1, '神秘动漫盲盒', '', '精选热门动漫周边', 'normal', 39.00, 59.00, 1, -1, 0, 1, 100, 1, 1],
  [2, 'SSR限定手办盒', '', '高概率出SSR', 'normal', 89.00, 129.00, 1, -1, 0, 1, 99, 1, 0],
  [3, '一番赏·星际迷航', '', '一番赏系列', 'yfs', 129.00, 199.00, 2, -1, 0, 1, 98, 0, 1],
  [4, '对对碰·夏日祭', '', '对对碰玩法', 'ddp', 59.00, 79.00, 3, -1, 0, 1, 97, 0, 0],
  [5, '福袋·新春限定', '', '新春福袋', 'luckyBag', 19.90, 39.90, 1, -1, 0, 1, 96, 0, 1]
];
for (const b of boxes) {
  db.prepare(`INSERT OR IGNORE INTO blind_box 
    (id,name,cover_image,desc_text,box_type,price,original_price,odds_group_id,stock,sales_count,status,sort,is_hot,is_new) 
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(...b);
}

// 奖品
const goods = [
  [1,1,'动漫钥匙扣','','N',30,30,30,-1,5,100,0,1],
  [2,1,'动漫徽章套装','','R',25,25,25,-1,15,90,0,1],
  [3,1,'亚克力立牌','','R',20,20,20,-1,25,80,0,1],
  [4,1,'毛绒挂件','','SR',15,15,15,-1,45,70,0,1],
  [5,1,'限量手办','','SSR',10,10,10,-1,120,60,1,1],
  [6,2,'普通手办','','R',40,40,40,-1,30,100,0,1],
  [7,2,'精装手办','','SR',30,30,30,-1,80,90,0,1],
  [8,2,'限定手办','','SSR',20,20,20,-1,150,80,0,1],
  [9,2,'金色传说手办','','SSR',10,10,10,-1,500,70,1,1],
  [10,3,'一番赏C赏','','R',50,50,50,-1,20,100,0,1],
  [11,3,'一番赏B赏','','SR',50,50,50,-1,60,90,0,1],
];
for (const g of goods) {
  db.prepare(`INSERT OR IGNORE INTO blind_box_goods 
    (id,box_id,goods_name,goods_image,goods_level,rate,demo_rate,star_rate,stock,prize_value,sort,is_guarantee,status) 
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(...g);
}

// 购买方案
const plans = [
  [1,1,'单抽',1,39.00,1.0,100],
  [2,1,'十连抽',10,351.00,0.9,90],
  [3,2,'单抽',1,89.00,1.0,100],
  [4,2,'五连抽',5,400.00,0.9,90],
  [5,3,'一番赏全套',1,129.00,1.0,100],
];
for (const p of plans) {
  db.prepare(`INSERT OR IGNORE INTO buy_plan (id,box_id,name,count,price,discount,sort) VALUES (?,?,?,?,?,?,?)`).run(...p);
}

// 商品分类
db.prepare('INSERT OR IGNORE INTO goods_category (id,name,icon,sort,status,parent_id) VALUES (?,?,?,?,?,?)').run(1,'手办','',100,1,0);
db.prepare('INSERT OR IGNORE INTO goods_category (id,name,icon,sort,status,parent_id) VALUES (?,?,?,?,?,?)').run(2,'周边','',90,1,0);
db.prepare('INSERT OR IGNORE INTO goods_category (id,name,icon,sort,status,parent_id) VALUES (?,?,?,?,?,?)').run(3,'服饰','',80,1,0);

// 商城商品
const shopGoods = [
  [1,1,'初音未来手办','','[]',199.00,299.00,50,10,'正版初音未来手办',1,100],
  [2,2,'动漫马克杯','','[]',49.00,69.00,100,25,'动漫主题马克杯',1,90],
  [3,3,'动漫T恤','','[]',89.00,129.00,30,5,'限量动漫T恤',1,80],
];
for (const g of shopGoods) {
  db.prepare(`INSERT OR IGNORE INTO goods (id,category_id,name,cover,images,price,original_price,stock,sales,desc_text,status,sort) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(...g);
}

// 给第一个用户充值（方便测试）
db.prepare('UPDATE member SET balance = 10000 WHERE id = 1').run();

// 统计
const boxCount = db.prepare('SELECT COUNT(*) as c FROM blind_box').get().c;
const goodsCount = db.prepare('SELECT COUNT(*) as c FROM blind_box_goods').get().c;
const versionCount = db.prepare('SELECT COUNT(*) as c FROM probability_version').get().c;
const memberCount = db.prepare('SELECT COUNT(*) as c FROM member').get().c;

console.log(`Seeding complete:`);
console.log(`  - ${boxCount} blind boxes`);
console.log(`  - ${goodsCount} prize items`);
console.log(`  - ${versionCount} probability versions`);
console.log(`  - ${memberCount} members`);
console.log(`  - User 1 balance set to 10000`);

db.close();
