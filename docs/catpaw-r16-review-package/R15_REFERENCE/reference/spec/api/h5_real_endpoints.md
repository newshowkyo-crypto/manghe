# H5 真实 API 端点规格

> 来源：浏览器实测 67/67 页全部网络请求（`src/probe/out/h5/*/net.json`）
> 约定：所有接口带 `lang=<locale>` 查询参数；鉴权走 token header。
> 实测端点 **117** 个，控制器分组 **13** 个。

## 一、实测调用（带完整参数）

### `Rank` (1)

| 方法 | 路径 | 次数 |
|---|---|---|
| GET | `/api/Rank/get_rank_info?interval=daily&uid=&lang=zh-CN` | 1 |

### `blind_box` (6)

| 方法 | 路径 | 次数 |
|---|---|---|
| GET | `/api/blind_box/box_match_guarantee_goods?blind_box_id=&lang=zh-CN` | 1 |
| GET | `/api/blind_box/get_fukubukuro_detail?type=0&blind_box_id=&current_xiang=&xiang_number=&lang=zh-CN` | 1 |
| GET | `/api/blind_box/get_pair_match_accumulate_info?box_id=&lang=zh-CN` | 1 |
| GET | `/api/blind_box/get_pair_match_box_goods?box_id=&lang=zh-CN` | 1 |
| GET | `/api/blind_box/get_yfs_box_detail?type=0&blind_box_id=&current_xiang=&xiang_number=&lang=zh-CN` | 1 |
| POST | `/api/blind_box/open` | 1 |

### `box` (1)

| 方法 | 路径 | 次数 |
|---|---|---|
| GET | `/api/box/probability_snapshot?blind_box_id=&lang=zh-CN` | 1 |

### `common` (75)

| 方法 | 路径 | 次数 |
|---|---|---|
| GET | `/api/common/get_advert?type=3&lang=zh-CN` | 1 |
| GET | `/api/common/get_advert?type=5&lang=zh-CN` | 1 |
| GET | `/api/common/get_advert?type=6&lang=zh-CN` | 1 |
| GET | `/api/common/get_advert?type=7&lang=zh-CN` | 1 |
| GET | `/api/common/get_agreement?name=&lang=zh-CN` | 1 |
| GET | `/api/common/get_agreement?name=box_pay&lang=zh-CN` | 2 |
| GET | `/api/common/get_agreement?name=delivery_rule&lang=zh-CN` | 2 |
| GET | `/api/common/get_agreement?name=lucky_bag_rule&lang=zh-CN` | 1 |
| GET | `/api/common/get_blind_box_by_type?type=&lang=zh-CN` | 1 |
| GET | `/api/common/get_blind_box_by_type?type=0&lang=zh-CN` | 1 |
| GET | `/api/common/get_blind_box_by_type?type=6&lang=zh-CN` | 1 |
| GET | `/api/common/get_blind_box_goods?blind_box_id=&lang=zh-CN` | 3 |
| GET | `/api/common/get_blind_box_odds?blind_box_id=&lang=zh-CN` | 1 |
| GET | `/api/common/get_blind_box_of_tower_max?lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=address_action&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=address_form_action&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=balance_action&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=certification_action&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=code_bonus_action&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=complaint_action&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=complaint_detail_action&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=complaint_submit_action&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=ddp_action&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=gameplay%2Ctower_result_modal_action&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=gameplay&lang=zh-CN` | 2 |
| GET | `/api/common/get_front_buttons?scene=gift_action&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=goods_detail&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=home_float%2Chome_grid%2Chome_section%2Chome_modal_action&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=invite_balance_action&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=invite_stat%2Cinvite_action%2Cinvite_poster_action&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=invite_withdraw_action&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=lord_detail&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=lucky_bag_action&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=my_order_action&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=my_profile%2Cmy_asset%2Cmy_order%2Cmy_grid%2Cmy_banner&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=order_detail_action&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=payment_result&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=points_goods_detail_action&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=points_mall_action&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=ranking_action&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=setup_cell&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=shop_advanced_action&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=shop_goods_detail&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=shop_pay_success&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=sign_in_action&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=team_action&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=tower_home_action&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=user_info_action&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=vip_action&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=warehouse_again_action&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=warehouse_box_action&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=warehouse_goods_action&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=warehouse_header&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=warehouse_safe_action&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=week_limit_action&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=welfare_choose_gift_action&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=welfare_create_action&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=welfare_float%2Cwelfare_room_detail&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=welfare_pool_detail&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=welfare_room_detail&lang=zh-CN` | 1 |
| GET | `/api/common/get_front_buttons?scene=welfare_room_password_action&lang=zh-CN` | 2 |
| GET | `/api/common/get_general?lang=zh-CN` | 1 |
| GET | `/api/common/get_goods_info?id=&lang=zh-CN` | 3 |
| POST | `/api/common/get_goods_list` | 2 |
| GET | `/api/common/get_goods_menu?lang=zh-CN` | 1 |
| GET | `/api/common/get_hot_blind_box?lang=zh-CN` | 2 |
| GET | `/api/common/get_my_share?share_ma=&uid=&st=0&type=0&lang=zh-CN` | 1 |
| GET | `/api/common/get_news?id=&lang=zh-CN` | 1 |
| GET | `/api/common/get_present_list?week_day=6&lang=zh-CN` | 1 |
| GET | `/api/common/get_pxbox_detail?id=&type=0&lang=zh-CN` | 1 |
| GET | `/api/common/get_sys_bank?lang=zh-CN` | 1 |
| GET | `/api/common/get_user_tasks?lang=zh-CN` | 1 |
| GET | `/api/common/pata_config?lang=zh-CN` | 1 |
| GET | `/api/common/pata_level_detail?level=&lang=zh-CN` | 1 |
| GET | `/api/common/towerRank?lang=zh-CN` | 2 |

### `complaint_api` (4)

| 方法 | 路径 | 次数 |
|---|---|---|
| GET | `/api/complaint_api/detail?id=&lang=zh-CN` | 4 |
| GET | `/api/complaint_api/get_complaint_config?lang=zh-CN` | 5 |
| GET | `/api/complaint_api/my_list?page=1&limit=20&lang=zh-CN` | 1 |
| GET | `/api/complaint_api/order_list?page=1&limit=100&lang=zh-CN` | 1 |

### `integral_points_coupon` (1)

| 方法 | 路径 | 次数 |
|---|---|---|
| GET | `/api/integral_points_coupon/detail?id=&lang=zh-CN` | 1 |

### `integral_points_goods` (3)

| 方法 | 路径 | 次数 |
|---|---|---|
| GET | `/api/integral_points_goods/get_categories?lang=zh-CN` | 1 |
| GET | `/api/integral_points_goods/goods_list?page=1&limit=12&myself_level=0&can_exchange=0&category_id=&lang=zh-CN` | 1 |
| GET | `/api/integral_points_goods/goods_list?page=1&limit=3&myself_level=0&can_exchange=0&category_id=&lang=zh-CN` | 1 |

### `member` (14)

| 方法 | 路径 | 次数 |
|---|---|---|
| GET | `/api/member/get_day_money?lang=zh-CN` | 1 |
| GET | `/api/member/get_my_card?lang=zh-CN` | 1 |
| GET | `/api/member/get_my_coupon?lang=zh-CN` | 1 |
| GET | `/api/member/get_my_team?type=1&page=1&lang=zh-CN` | 1 |
| GET | `/api/member/get_qiandao_set_list?lang=zh-CN` | 1 |
| GET | `/api/member/get_user_info?lang=zh-CN` | 1 |
| GET | `/api/member/get_wxamp_share_qrcode?lang=zh-CN` | 1 |
| GET | `/api/member/money_log?type=1&page=1&change_type=0&lang=zh-CN` | 1 |
| GET | `/api/member/money_log?type=2&page=1&change_type=0&lang=zh-CN` | 1 |
| GET | `/api/member/money_log?type=6&page=1&change_type=0&lang=zh-CN` | 1 |
| GET | `/api/member/money_log?type=7&page=1&change_type=0&lang=zh-CN` | 1 |
| GET | `/api/member/my_address?lang=zh-CN` | 3 |
| GET | `/api/member/privacy_center?lang=zh-CN` | 1 |
| GET | `/api/member/withdrawal_log?page=1&lang=zh-CN` | 1 |

### `order` (6)

| 方法 | 路径 | 次数 |
|---|---|---|
| GET | `/api/order/get_goods_order?page=1&status=0&lang=zh-CN` | 1 |
| GET | `/api/order/get_goods_order_info?order_id=&lang=zh-CN` | 1 |
| GET | `/api/order/get_prize_record?page=1&limit=10&goods_source_type=0%2C2%2C7%2C8&in_safe_box=0&lang=zh-CN` | 1 |
| GET | `/api/order/get_prize_record?page=1&limit=10&in_safe_box=0&lang=zh-CN` | 2 |
| GET | `/api/order/get_prize_record?page=1&limit=12&in_safe_box=0&goods_source_type=0%2C2%2C7%2C8&lang=zh-CN` | 1 |
| GET | `/api/order/prize_give_log?page=1&type=0&lang=zh-CN` | 1 |

### `prizeRecord` (1)

| 方法 | 路径 | 次数 |
|---|---|---|
| GET | `/api/prizeRecord/get_latest_prize_records?lang=zh-CN` | 1 |

### `prize_record` (1)

| 方法 | 路径 | 次数 |
|---|---|---|
| GET | `/api/prize_record/get_prize_records?page=1&blind_box_id=&odds_id=0&lang=zh-CN` | 1 |

### `welfare_pool` (2)

| 方法 | 路径 | 次数 |
|---|---|---|
| GET | `/api/welfare_pool/detail?id=&lang=zh-CN` | 1 |
| GET | `/api/welfare_pool/list?page=1&limit=200&lang=zh-CN` | 1 |

### `welfare_room` (2)

| 方法 | 路径 | 次数 |
|---|---|---|
| GET | `/api/welfare_room/detail?room_id=&lang=zh-CN` | 1 |
| GET | `/api/welfare_room/list?page=1&limit=10&selectType=all&lang=zh-CN` | 1 |


## 二、静态解析补充（未在本次实测中出现，需按需实现）

- `METHOD_IN_JS ﻿path`
- `POST /api/Identity/verify`
- `POST /api/blind_box/lock_box`
- `POST /api/blind_box/unlock_box`
- `POST /api/common/exchange_shop_coupon`
- `POST /api/common/get_coupon`
- `POST /api/complaint_api/cancel`
- `POST /api/complaint_api/send_message`
- `POST /api/complaint_api/submit`
- `POST /api/compliance/age_confirm`
- `POST /api/integral_points_coupon/exchange`
- `POST /api/integral_points_goods/exchange_goods`
- `POST /api/member/add_address`
- `POST /api/member/bind_invite_code`
- `POST /api/member/bind_mobile`
- `POST /api/member/cancel_account_delete`
- `POST /api/member/cdkey`
- `POST /api/member/change_info`
- `POST /api/member/delete_address`
- `POST /api/member/edit_address`
- `POST /api/member/get_task_info`
- `POST /api/member/receive_coupon`
- `POST /api/member/request_account_delete`
- `POST /api/member/request_data_export`
- `POST /api/member/share`
- `POST /api/member/update_privacy_preferences`
- `POST /api/member/withdrawal`
- `POST /api/order/apply_deliver`
- `POST /api/order/confirm_deliver`
- `POST /api/order/prize_exchange`
- `POST /api/order/prize_give`
- `POST /api/order/redraw_prize`
- `POST /api/pay/buy_goods_to_warehouse`
- `POST /api/pay/get_box_price`
- `POST /api/pay/go_goods_pay`
- `POST /api/pay/go_pay`
- `POST /api/pay/juhepay_query`
- `POST /api/pay/newer_pay`
- `POST /api/pay/paypal_capture`
- `POST /api/pay/recharge_balance`
- `POST /api/pay/risk_check`
- `POST /api/prize_record/advanced_exchange`
- `POST /api/prize_record/advanced_exchange_coupon`
- `POST /api/welfare_room/create`
- `POST /api/welfare_room/join`
- `UNSPECIFIED /api/Rank/get_rank_info`
- `UNSPECIFIED /api/Rank/get_rank_prize_info`
- `UNSPECIFIED /api/blind_box/box_match_guarantee_goods`
- `UNSPECIFIED /api/blind_box/cancel_queue`
- `UNSPECIFIED /api/blind_box/choose_wish_goods`
- `UNSPECIFIED /api/blind_box/get_challengers_count`
- `UNSPECIFIED /api/blind_box/get_fukubukuro_box_xiang_list`
- `UNSPECIFIED /api/blind_box/get_fukubukuro_detail`
- `UNSPECIFIED /api/blind_box/get_lt_box_xiang_list`
- `UNSPECIFIED /api/blind_box/get_pair_match_accumulate_info`
- `UNSPECIFIED /api/blind_box/get_pair_match_box_goods`
- `UNSPECIFIED /api/blind_box/get_queue_status`
- `UNSPECIFIED /api/blind_box/get_yfs_box_detail`
- `UNSPECIFIED /api/blind_box/get_yfs_box_xiang_list`
- `UNSPECIFIED /api/blind_box/join_queue`
- `UNSPECIFIED /api/blind_box/open_wish_card`
- `UNSPECIFIED /api/blind_box/pair_box_collision`
- `UNSPECIFIED /api/box/probability_snapshot`
- `UNSPECIFIED /api/common/get_advert`
- `UNSPECIFIED /api/common/get_agreement`
- `UNSPECIFIED /api/common/get_blind_box_by_type`
- `UNSPECIFIED /api/common/get_blind_box_goods`
- `UNSPECIFIED /api/common/get_blind_box_odds`
- `UNSPECIFIED /api/common/get_blind_box_of_tower_max`
- `UNSPECIFIED /api/common/get_blind_source_box_goods`
- `UNSPECIFIED /api/common/get_config`
- `UNSPECIFIED /api/common/get_front_buttons`
- `UNSPECIFIED /api/common/get_general`
- `UNSPECIFIED /api/common/get_goods_info`
- `UNSPECIFIED /api/common/get_goods_menu`
- `UNSPECIFIED /api/common/get_hot_blind_box`
- `UNSPECIFIED /api/common/get_lt_odds`
- `UNSPECIFIED /api/common/get_my_share`
- `UNSPECIFIED /api/common/get_news`
- `UNSPECIFIED /api/common/get_pkhouse_list`
- `UNSPECIFIED /api/common/get_present_list`
- `UNSPECIFIED /api/common/get_pxbox_detail`
- `UNSPECIFIED /api/common/get_shop_coupon_info`
- `UNSPECIFIED /api/common/get_shop_coupons`
- `UNSPECIFIED /api/common/get_sys_bank`
- `UNSPECIFIED /api/common/get_user_tasks`
- `UNSPECIFIED /api/common/pata_config`
- `UNSPECIFIED /api/common/pata_level_detail`
- `UNSPECIFIED /api/common/towerRank`
- `UNSPECIFIED /api/complaint_api/detail`
- `UNSPECIFIED /api/complaint_api/get_complaint_config`
- `UNSPECIFIED /api/complaint_api/my_list`
- `UNSPECIFIED /api/complaint_api/order_list`
- `UNSPECIFIED /api/integral_points_coupon/detail`
- `UNSPECIFIED /api/integral_points_coupon/index`
- `UNSPECIFIED /api/integral_points_goods/get_categories`
- `UNSPECIFIED /api/integral_points_goods/goods_detail`
- `UNSPECIFIED /api/integral_points_goods/goods_list`
- `UNSPECIFIED /api/login/account_login`
- `UNSPECIFIED /api/login/account_register`
- `UNSPECIFIED /api/login/account_reset_password`
- `UNSPECIFIED /api/login/email_code_login`
- `UNSPECIFIED /api/login/email_password_login`
- `UNSPECIFIED /api/login/email_password_register`
- `UNSPECIFIED /api/login/forgot_password`
- `UNSPECIFIED /api/login/google_ticket_login`
- `UNSPECIFIED /api/login/h5_wx_login`
- `UNSPECIFIED /api/login/mobile_login`
- `UNSPECIFIED /api/login/mp_wechat_login`
- `UNSPECIFIED /api/login/send_email_code`
- `UNSPECIFIED /api/login/send_sms`
- `UNSPECIFIED /api/lord_record/list`
- `UNSPECIFIED /api/member/find_coupon`
- `UNSPECIFIED /api/member/get_address`
- `UNSPECIFIED /api/member/get_day_money`
- `UNSPECIFIED /api/member/get_my_card`
- `UNSPECIFIED /api/member/get_my_coupon`
- `UNSPECIFIED /api/member/get_my_team`
- `UNSPECIFIED /api/member/get_qiandao_set_list`
- `UNSPECIFIED /api/member/get_user_info`
- `UNSPECIFIED /api/member/get_wxamp_share_qrcode`
- `UNSPECIFIED /api/member/money_log`
- `UNSPECIFIED /api/member/my_address`
- `UNSPECIFIED /api/member/privacy_center`
- `UNSPECIFIED /api/member/qiandao`
- `UNSPECIFIED /api/member/withdrawal_log`
- `UNSPECIFIED /api/order/draw_audit`
- `UNSPECIFIED /api/order/get_apply_deliver_price`
- `UNSPECIFIED /api/order/get_blind_box_order`
- `UNSPECIFIED /api/order/get_express_data`
- `UNSPECIFIED /api/order/get_goods_order`
- `UNSPECIFIED /api/order/get_goods_order_info`
- `UNSPECIFIED /api/order/get_prize_record`
- `UNSPECIFIED /api/order/prize_give_log`
- `UNSPECIFIED /api/pay/get_goods_freight_quote`
- `UNSPECIFIED /api/pay/get_order_status`
- `UNSPECIFIED /api/pay/order_details`
- `UNSPECIFIED /api/prizeRecord/get_latest_prize_records`
- `UNSPECIFIED /api/prize_record/get_prize_records`
- `UNSPECIFIED /api/prize_record/get_welfare_room_winners`
- `UNSPECIFIED /api/prize_record/move_to_safe_box`
- `UNSPECIFIED /api/red_packet/get_info`
- `UNSPECIFIED /api/red_packet/get_log`
- `UNSPECIFIED /api/red_packet/use_code`
- `UNSPECIFIED /api/upload/image`
- `UNSPECIFIED /api/upload/upload`
- `UNSPECIFIED /api/welfare_pool/detail`
- `UNSPECIFIED /api/welfare_pool/join`
- `UNSPECIFIED /api/welfare_pool/list`
- `UNSPECIFIED /api/welfare_room/detail`
- `UNSPECIFIED /api/welfare_room/list`
