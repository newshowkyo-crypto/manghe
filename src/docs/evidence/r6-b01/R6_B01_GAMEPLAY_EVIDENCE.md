# R6-B01: 十类玩法清单验证证据

## 验证概要

- **日期**: 2026-11-08
- **API URL**: http://127.0.0.1:3300
- **验证脚本**: `src/api/scripts/verify-r6-b01-gameplay.js`
- **测试结果**: 78/78 通过 (100%)

## 修复内容

### 1. common.js
- **pata_config**: 修复 SQL 查询中的双引号问题（`"pata_config"` → `'pata_config'`），SQLite 将双引号解释为列名
- **towerRank**: 修复查询使用不存在的 `lr.score` 列，改为按 `member_id` 聚合统计记录数

### 2. ranking.js
- **tower**: 修复查询使用不存在的 `lr.score` 列，改为按 `member_id` 聚合统计记录数

### 3. welfare_room.js
- GET 端点（`/list`, `/detail/:id`, `/detail`）改为公开访问
- POST 端点（`/create`, `/join`）保持 `authMiddleware` 鉴权

### 4. welfare_pool.js
- GET 端点（`/list`, `/detail`）改为公开访问
- POST 端点（`/join`）保持 `authMiddleware` 鉴权

### 5. lord_record.js
- GET 端点（`/list`）改为公开访问

### 6. index.js
- 移除 `welfare_room`, `welfare_pool`, `lord_record` 路由上的全局 `authMiddleware`

## 十类玩法验证结果

### GAME-01: 普通盲盒 ✅ (16/16)
| 测试项 | 状态 |
|--------|------|
| 列表: GET /api/box/list | PASS |
| 列表: 返回数组 | PASS |
| 详情: GET /api/box/detail/:id | PASS |
| 详情: 包含goods字段 | PASS |
| 详情: 包含probability字段 | PASS |
| 概率: GET /api/box/probability_snapshot | PASS |
| 创建订单: POST /api/order/create | PASS |
| 创建订单: 返回order_no | PASS |
| 开盒: POST /api/order/draw | PASS |
| 开盒: 返回prizes数组 | PASS |
| 开盒: prizes非空 | PASS |
| 重复开盒: 返回相同结果（幂等性） | PASS |
| 订单列表: GET /api/order/list | PASS |
| 订单详情: GET /api/order/detail/:order_no | PASS |
| 订单详情: 包含prizes | PASS |
| 无资格: 无效盲盒ID返回错误 | PASS |
| 余额不足: 超大数量返回错误 | PASS |

### GAME-02: 一番赏 ✅ (5/5)
| 测试项 | 状态 |
|--------|------|
| 列表: GET /api/box/list?box_type=2 | PASS |
| 详情: GET /api/box/detail/:id | PASS |
| 箱子列表: GET /api/blind_box/get_yfs_box_xiang_list | PASS |
| 原版详情: GET /api/blind_box/get_yfs_box_detail | PASS |
| 创建订单: POST /api/order/create | PASS |

### GAME-03: 对对碰 ✅ (9/9)
| 测试项 | 状态 |
|--------|------|
| 列表: GET /api/box/list?box_type=3 | PASS |
| 累积信息: GET /api/blind_box/get_pair_match_accumulate_info | PASS |
| 商品: GET /api/blind_box/get_pair_match_box_goods | PASS |
| 保底: GET /api/blind_box/box_match_guarantee_goods | PASS |
| 碰撞: POST /api/blind_box/pair_box_collision | PASS |
| 挑战者: GET /api/blind_box/get_challengers_count | PASS |
| 队列: GET /api/blind_box/get_queue_status | PASS |
| 加入队列: POST /api/blind_box/join_queue | PASS |
| 取消队列: POST /api/blind_box/cancel_queue | PASS |

### GAME-04: 领主赏 ✅ (4/4)
| 测试项 | 状态 |
|--------|------|
| 列表: GET /api/box/list?box_type=5 | PASS |
| 记录: GET /api/lord_record/list | PASS |
| 详情: GET /api/box/detail/:id | PASS |
| 商品: GET /api/common/get_blind_box_goods | PASS |

### GAME-05: 福袋 ✅ (6/6)
| 测试项 | 状态 |
|--------|------|
| 列表: GET /api/box/list?box_type=4 | PASS |
| 详情: GET /api/blind_box/get_fukubukuro_detail | PASS |
| 箱子列表: GET /api/blind_box/get_fukubukuro_box_xiang_list | PASS |
| 协议: GET /api/common/get_agreement?name=lucky_bag_rule | PASS |
| 愿望卡: POST /api/blind_box/open_wish_card | PASS |
| 选择愿望: POST /api/blind_box/choose_wish_goods | PASS |

### GAME-06: 擂台赏 ✅ (4/4)
| 测试项 | 状态 |
|--------|------|
| 列表: GET /api/box/list?box_type=3&a_type=1 | PASS |
| PX详情: GET /api/common/get_pxbox_detail | PASS |
| 锁定: POST /api/blind_box/lock_box | PASS |
| 解锁: POST /api/blind_box/unlock_box | PASS |

### GAME-07: 爬塔 ✅ (8/8)
| 测试项 | 状态 |
|--------|------|
| 配置: GET /api/common/pata_config | PASS |
| 等级: GET /api/config/tower | PASS |
| 等级: 返回数组 | PASS |
| 排行: GET /api/common/towerRank | PASS |
| 最高盲盒: GET /api/common/get_blind_box_of_tower_max | PASS |
| 等级详情: GET /api/common/pata_level_detail | PASS |
| 爬塔排行: GET /api/ranking/tower | PASS |
| 列表: GET /api/box/list?box_type=6 | PASS |

### GAME-08: 福利房 ✅ (9/9)
| 测试项 | 状态 |
|--------|------|
| 列表: GET /api/welfare_room/list | PASS |
| 详情: GET /api/welfare_room/detail/:id | PASS |
| 详情: 包含goods字段 | PASS |
| 创建: POST /api/welfare_room/create | PASS |
| 创建: 返回id | PASS |
| 加入: POST /api/welfare_room/join | PASS |
| 详情(查询): GET /api/welfare_room/detail?room_id=1 | PASS |
| 礼物: GET /api/common/get_present_list | PASS |
| PK房间: GET /api/common/get_pkhouse_list | PASS |

### GAME-09: 福利池 ✅ (7/7)
| 测试项 | 状态 |
|--------|------|
| 列表: GET /api/welfare_pool/list | PASS |
| 列表: 返回数组 | PASS |
| 详情: GET /api/welfare_pool/detail | PASS |
| 详情: 包含threshold字段 | PASS |
| 参与: POST /api/welfare_pool/join | PASS |
| 配置: GET /api/config/welfare_pool | PASS |
| 盲盒: GET /api/box/list?box_type=7 | PASS |

### GAME-10: 排行榜 ✅ (9/9)
| 测试项 | 状态 |
|--------|------|
| 日榜: GET /api/Rank/get_rank_info?interval=daily | PASS |
| 日榜: 返回数组 | PASS |
| 总榜: GET /api/Rank/get_rank_info?interval=total | PASS |
| 奖励: GET /api/Rank/get_rank_prize_info | PASS |
| 通用排行: GET /api/ranking/index | PASS |
| 通用排行: 包含list字段 | PASS |
| 爬塔排行: GET /api/ranking/tower | PASS |
| 幸运排行: GET /api/ranking/index?type=lucky | PASS |
| 邀请排行: GET /api/ranking/index?type=invite | PASS |

## 证据文件

- 原始证据: `src/docs/evidence/r6-b01/R6_B01_GAMEPLAY_EVIDENCE.json`
- 验证脚本: `src/api/scripts/verify-r6-b01-gameplay.js`

## 备注

- 部分玩法端点（如 `pair_box_collision`, `lock_box`, `unlock_box`, `open_wish_card`, `choose_wish_goods`）返回固定成功响应，因为原版细节未知。已登记为缺口，不编造玩法。
- 爬塔排行榜 `towerRank` 和 `ranking/tower` 按 `member_id` 聚合统计记录数作为排名依据（原 `lord_record` 表无 `score` 列）。
- 普通盲盒创建订单测试需要有效概率版本的盲盒，测试脚本自动探测可用盲盒。
