# 十玩法规则表（B01-C01）

每行含规则来源、资格/费用/次数/保底/锁箱/队列、候选、参与/开奖/排行/结算/退出。
规则来源标注原证据路径；本地实现标注源码路径。

## GAME-01 普通盲盒（boxList/boxDetails/openBox）

- **规则来源**：原 H5 页面 `pages-home-boxList`/`pages-home-boxDetails`/`pages-home-openBox`；原表 `blind_box`/`blind_box_goods`/`odds_item`；概率版本 `probability_version`。
- **资格/费用**：登录会员；`blind_box.price`（REAL，单位元）；多币种按 `currency_rate` 转换（`src/api/lib/money.js`）。
- **次数/保底**：`buy_count` 受 `MAX_BUY_COUNT` 限制；保底由 `blind_box.baodi`/`baodi_data` 配置，概率版本 `probability_version` 锁定候选快照。
- **锁箱/队列**：`blind_box.queue_mode` 控制排队；`lock_enabled`/`lock_duration`/`lock_trigger_percent` 控制锁箱。
- **候选**：`blind_box_goods` 按 `odds_group_id` 关联 `odds_item`，`probability_version.snapshot_data` 锁定候选 goods_ids。
- **参与/开奖**：`POST /api/order/create`（创建订单）→ `POST /api/blind_box/open`（开奖，支持 order_no 重试）；`src/api/routes/order.js` + `src/api/lib/probability.js`。
- **结算/退出**：`prize_record` 记录奖品；`money_log` 记录资金；`blind_box_order.status` 2=已支付；取消/确认收货由 `goods-order-lifecycle.js` 处理。
- **证据**：`docs/evidence/r14-20261109T073226Z-da236e/batch2-yfs-1794214151104/`（open 相关）；`regression-20261109T084902727.log`。

## GAME-02 一番赏（yfs/index/changeBox）

- **规则来源**：原 H5 `pages-home-yfs-index`/`pages-home-yfs-changeBox`；原表 `blind_box.xiang_count`/`blind_box_xiang`；契约 `gameplay-public-call-contracts.json` 中 `pages-home-yfs-changeBox` 的 `calls: []`（无 API 调用）。
- **资格/费用**：登录会员；`blind_box.price`；箱号选择免费（changeBox 不调 /order/exchange）。
- **次数/保底**：每个箱号只能被一个会员持有；`xiang_count` 控制总箱号数。
- **锁箱/队列**：`lock_enabled`/`lock_duration`/`lock_trigger_percent`；`blind_box_xiang.status` 0=可选/1=锁定/2=排队中；`join_queue`/`cancel_queue`。
- **候选**：`blind_box_xiang` 按 `xiang_number` 1..xiang_count。
- **参与/开奖**：箱号选择返回（`YfsChangeBox.vue` 写 sessionStorage）；锁箱 `POST /api/blind_box/lock_box`；排队 `POST /api/blind_box/join_queue`。
- **结算/退出**：`blind_box_xiang_event` 审计；解锁 `POST /api/blind_box/unlock_box`；取消排队 `POST /api/blind_box/cancel_queue`。
- **实现**：`src/api/lib/yfs-xiang.js`。
- **证据**：`batch2-yfs-1794214151104/results.json`（yfs 13 项）。

## GAME-03 对对碰（ddp/index/peizeList）

- **规则来源**：原 H5 `pages-home-ddp-index`/`pages-home-ddp-peizeList`；原表 `ddp_probability(box_id,win_rate)`/`ddp_record`/`ddp_guarantee_goods`；契约 `choose_wish_goods`/`pair_box_collision`/`open_wish_card`/`get_pair_match_accumulate_info`/`get_pair_match_box_goods`/`box_match_guarantee_goods`。
- **资格/费用**：登录会员；`blind_box.price`；碰撞消耗由调用方决定（本实现仅状态变更，不扣款）。
- **次数/保底**：`ddp_probability.win_rate` 命中概率；`ddp_member_state.accumulate_count` 累积未命中次数；`guarantee_threshold` 达阈值后 `open_wish_card` 必中。
- **锁箱/队列**：不适用（对对碰无箱号锁）。
- **候选**：`blind_box_goods` 按 box_id；`ddp_guarantee_goods` 保底奖品池。
- **参与/开奖**：`POST /api/blind_box/choose_wish_goods`（选愿望）→ `POST /api/blind_box/pair_box_collision`（碰撞）→ `POST /api/blind_box/open_wish_card`（保底开卡）。
- **结算/退出**：`ddp_record` 记录碰撞结果；`ddp_event` 审计；累积清零。
- **实现**：`src/api/lib/pair-match.js`。
- **证据**：`batch2-yfs-1794214151104/results.json`（ddp 8 项）。

## GAME-04 领主赏（lord/index）

- **规则来源**：原 H5 `pages-home-lord-index`；原表 `blind_box.lord_reward`/`last_goods_id`/`total_box_count`；`lord_record(box_id,member_id,prize_id)`；契约 `get_challengers_count`/`lord_record/list`/`get_blind_box_goods`/`get_blind_box_odds`。
- **资格/费用**：登录会员；`blind_box.price`；领取箱号免费。
- **次数/保底**：`total_box_count` 控制总箱号数；每个箱号唯一持有。
- **锁箱/队列**：箱号持有即锁定（`lord_holding` UNIQUE(box_id,xiang_number)）。
- **候选**：`blind_box_goods` 按 box_id；`lord_reward` 奖励。
- **参与/开奖**：`POST /api/common/lord_acquire`（领取箱号）；领完后自动选主（最后持有者）。
- **结算/退出**：`lord_box_status.status` active/completed；`lord_event` 审计；`lord_record/list` 查询。
- **实现**：`src/api/lib/gameplay-lord.js`。
- **证据**：`batch2-yfs-1794214151104/results.json`（lord 7 项）。

## GAME-05 福袋（luckyBag/index）

- **规则来源**：原 H5 `pages-home-luckyBag-index`；原表 `blind_box.box_type=4`；契约 `get_fukubukuro_detail`/`get_fukubukuro_box_xiang_list`（501 未实现）。
- **资格/费用**：登录会员；`blind_box.price`。
- **次数/保底**：待原规则确认。
- **锁箱/队列**：待原规则确认。
- **候选**：`blind_box_goods` 按 box_id。
- **参与/开奖**：`GET /api/blind_box/get_fukubukuro_detail`（详情）；箱号列表未实现（501）。
- **结算/退出**：待原规则确认。
- **实现**：`src/api/routes/blind_box.js`（详情端点浅实现；箱号列表 501）。
- **证据**：`regression-20261109T084902727.log`（止损用例确认 501）。

## GAME-06 擂台赏（ring/index）

- **规则来源**：原 H5 `pages-home-ring-index`；原表 `blind_box.pk_integer`/`a_type=1`；契约 `get_pxbox_detail`/`get_lt_odds`/`get_pkhouse_list`。
- **资格/费用**：登录会员；`blind_box.price`；挑战消耗由调用方决定（本实现仅状态变更）。
- **次数/保底**：`ring_battle.total_challenges` 累计挑战次数；无保底。
- **锁箱/队列**：不适用（PK 即时挑战）。
- **候选**：`blind_box_goods` 按 box_id；`get_lt_odds` 按箱号返回概率。
- **参与/开奖**：`POST /api/common/ring_challenge`（PK 挑战，高者胜）；`GET /api/common/get_pkhouse_list`（房间列表）。
- **结算/退出**：`ring_challenge_record` 记录胜负；`ring_event` 审计；`ring_battle.status` open/closed。
- **实现**：`src/api/lib/gameplay-ring.js`。
- **证据**：`batch2-yfs-1794214151104/results.json`（ring 7 项）。

## GAME-07 爬塔（pt/index/details/ranking）

- **规则来源**：原 H5 `pages-home-pt-index`/`pages-home-pt-details`/`pages-home-pt-ranking`；原表 `tower_level(level_no,prob_up,prob_same,prob_down,consecutive_up_bonus,consecutive_up_threshold,drop_safety_enabled,drop_safety_count,hidden_prize_goods_id,reward_type,reward_id,reward_qty)`；契约 `pata_config`/`pata_level_detail`/`towerRank`/`get_blind_box_of_tower_max`。
- **资格/费用**：登录会员；`blind_box.price`；挑战消耗由调用方决定（本实现仅状态变更）。
- **次数/保底**：`consecutive_up_threshold` 连升奖励阈值；`drop_safety_count` 降级保护阈值；`hidden_prize_goods_id` 隐藏奖品。
- **锁箱/队列**：不适用（爬塔独立进度）。
- **候选**：`tower_level` 按 blind_box_id + level_no。
- **参与/开奖**：`POST /api/common/tower_challenge`（挑战，按 prob_up/prob_same/prob_down 判定）；`GET /api/common/towerRank`（排行）。
- **结算/退出**：`tower_member_progress` 记录 current/best/challenge_count；`tower_event` 审计。
- **实现**：`src/api/lib/gameplay-tower.js`。
- **证据**：`batch2-yfs-1794214151104/results.json`（tower 8 项）。

## GAME-08 福利房（welfare/createRoom/details/chooseGift）

- **规则来源**：原 H5 `pages-home-welfare-createRoom`/`pages-home-welfare-details`/`pages-home-welfare-chooseGift`；原表 `welfare_room`/`welfare_participant`；契约 `welfare_room/create`/`welfare_room/join`。
- **资格/费用**：登录会员；创建房间需 `password`（可选）；`max_members` 限制人数。
- **次数/保底**：`draw_at` 指定开奖时间；`settlement_policy` 结算策略。
- **锁箱/队列**：不适用（房间参与制）。
- **候选**：`welfare_room` 按 id。
- **参与/开奖**：`POST /api/welfare_room/create`（创建）；`POST /api/welfare_room/join`（参与）；结算由 `welfare.js` 处理。
- **结算/退出**：`welfare_room.status`/`settled_at`；`welfare_participant` 记录参与。
- **实现**：`src/api/routes/welfare_room.js`/`welfare.js`（原实现）；分配规则 `local_uniform_per_gift_v1` 仅显式模拟，默认关闭。
- **证据**：`regression-20261109T084902727.log`（welfare 相关用例）。

## GAME-09 福利池（welfarePool/index/welfarePoolDetail）

- **规则来源**：原 H5 `pages-home-welfarePool-index`/`pages-home-welfarePoolDetail`；原表 `blind_box.box_type=7`；契约 `welfare_pool/join`（501 未实现）。
- **资格/费用**：登录会员；`blind_box.price`。
- **次数/保底**：待原规则确认。
- **锁箱/队列**：待原规则确认。
- **候选**：待原规则确认。
- **参与/开奖**：`POST /api/welfare_pool/join`（未实现，501）。
- **结算/退出**：待原规则确认。
- **实现**：未实现（501）。
- **证据**：`regression-20261109T084902727.log`（止损用例确认 501）。

## GAME-10 排行榜（ranking/index）

- **规则来源**：原 H5 `pages-home-ranking-index`；契约 `Rank/get_rank_info`/`Rank/get_rank_prize_info`；原表 `money_log`/`rank_prize_log`。
- **资格/费用**：公开访问；`interval` daily/all。
- **次数/保底**：不适用（统计排行）。
- **锁箱/队列**：不适用。
- **候选**：`member` + `money_log` 聚合。
- **参与/开奖**：`GET /api/Rank/get_rank_info`（排行）；`GET /api/Rank/get_rank_prize_info`（奖励记录）。
- **结算/退出**：`rank_prize_log` 记录奖励发放。
- **实现**：`src/api/routes/rank.js`。
- **证据**：`regression-20261109T084902727.log`。
