# 后台配置字段规格（目标站实测表单）

> 来源：目标站后台真实 HTML 表单（`admin_pages/`），逐字段 name/type 提取。
> 复刻时后台需提供**完全同名**的字段，以保证配置可无损迁移。


## 站点基础配置（90 字段）

来源：`admin_general_website.html`

| # | 字段名 | 类型 | 中文标签 |
|---|---|---|---|
| 1 | `app_name` | text | APP名称 |
| 2 | `app_name_en` | text | APP英文名称 |
| 3 | `app_name_es` | text | APP西语名称 |
| 4 | `logo` | text | 站点Logo |
| 5 | `user_img` | text | 用户默认头像 |
| 6 | `bg_music_url` | text | 背景音乐外链 |
| 7 | `kefu_image` | text | 客服二维码 |
| 8 | `is_open_group_qrcode` | checkbox | 扫码进群开关 |
| 9 | `group_qrcode` | text | 进群二维码 |
| 10 | `wx_share_title` | text | 分享标题 |
| 11 | `wx_share_title_en` | text | 分享英文标题 |
| 12 | `wx_share_title_es` | text | 分享西语标题 |
| 13 | `wx_share_desc` | text | 分享描述 |
| 14 | `wx_share_desc_en` | text | 分享英文描述 |
| 15 | `wx_share_desc_es` | text | 分享西语描述 |
| 16 | `wx_share_image` | text | 分享缩略图 |
| 17 | `share_bg` | text | 邀请底图 |
| 18 | `share_ewm_bg` | text | APP/小程序推广二维码底图 |
| 19 | `h5_share_ewm_bg` | text | H5推广二维码底图 |
| 20 | `matching_card_bg` | text | 对对碰卡片底图 |
| 21 | `h5_url` | text | H5炮灰链接 |
| 22 | `tg_h5_url` | text | H5推广链接 |
| 23 | `icp_record` | text | ICP备案号 |
| 24 | `ios_down_url` | text | IOS下载地址 |
| 25 | `android_down_url` | text | 安卓下载地址 |
| 26 | `daily_coupon_icon` | text | 公告内容 |
| 27 | `daily_box_icon` | text | 英文公告内容 |
| 28 | `daily_balance_icon` | text | 西语公告内容 |
| 29 | `old_wxamp_appid` | text | 优惠券图标 |
| 30 | `wxamp_appid` | text | 盲盒图标 |
| 31 | `wxamp_appkey` | text/password | 余额图标 |
| 32 | `wxamp_pay_appid` | text | 旧小程序ID |
| 33 | `wxamp_pay_appkey` | text/password | 小程序ID |
| 34 | `app_alipay_status` | radio | 小程序密钥 |
| 35 | `app_alipay_status` | radio | 支付商户号 |
| 36 | `app_alipay2_status` | radio | 支付密钥 |
| 37 | `app_alipay2_status` | radio | App支付宝 |
| 38 | `app_juhepay_status` | radio | App支付宝2 |
| 39 | `app_juhepay_status` | radio | App聚合支付宝 |
| 40 | `juhepay_mchid` | text | 聚合支付商户号 |
| 41 | `juhepay_appid` | text | 聚合支付AppID |
| 42 | `juhepay_appkey` | text/password | 聚合支付AppKey |
| 43 | `app_heepay_status` | radio | App汇付支付 |
| 44 | `app_heepay_status` | radio | 汇付商户号 |
| 45 | `heepay_agent_id` | text | 汇付密钥 |
| 46 | `heepay_key` | text/password | App微信 |
| 47 | `app_wxpay_status` | radio | app号码认证AK |
| 48 | `app_wxpay_status` | radio | app号码认证SK |
| 49 | `app_mobile_ak` | text | 支付宝应用ID 1 |
| 50 | `app_mobile_sk` | text | 支付宝私钥 1  |
| 51 | `app_alipay_appid` | text | 支付宝公钥 1 |
| 52 | `app_alipay_rsaPrivateKey` | text/password | 支付宝应用ID 2 |
| 53 | `app_alipay_appid2` | text | 支付宝私钥 2  |
| 54 | `app_alipay_rsaPrivateKey2` | text/password | 支付宝公钥 2  |
| 55 | `app_wxpay_mchid` | text | 微信商户ID |
| 56 | `app_wxpay_key` | text/password | 微信商户KEY |
| 57 | `app_wxopen_appid` | text | 微信开放平台ID |
| 58 | `app_wxopen_appkey` | text/password | 微信开放平台密钥 |
| 59 | `h5_alipay_type` | radio | H5支付宝模式 |
| 60 | `h5_alipay_type` | radio | H5微信模式 |
| 61 | `h5_alipay_type` | radio | H5支付宝 |
| 62 | `h5_wxpay_type` | radio | H5微信 |
| 63 | `h5_wxpay_type` | radio | 付呗appid |
| 64 | `epay_alipay_status` | radio | 付呗appkey |
| 65 | `epay_alipay_status` | radio | 付呗门店号 |
| 66 | `epay_wxpay_status` | radio | 易支付访问模式 |
| 67 | `epay_wxpay_status` | radio | 易支付API |
| 68 | `fb_appid` | text | 易支付ID |
| 69 | `fb_appkey` | text/password | 易支付密钥 |
| 70 | `fb_store_id` | text | 支付宝应用ID |
| 71 | `epay_api_transport` | text | 支付宝私钥 |
| 72 | `epay_api_url` | text | 支付宝公钥 |
| 73 | `epay_api_id` | text | 微信AppID |
| 74 | `epay_api_key` | text/password | 微信AppKey |
| 75 | `h5_alipay_appid` | text | 微信商户ID |
| 76 | `h5_alipay_rsaPrivateKey` | text/password | 微信商户KEY |
| 77 | `h5_wxpay_appid` | text | 快递100Key |
| 78 | `h5_wxpay_appkey` | text | 快递100customer |
| 79 | `h5_wxpay_mchid` | text | 短信宝账号 |
| 80 | `h5_wxpay_mchkey` | text/password | 短信宝密码 |
| 81 | `express_delivery_key` | text/password | 短信签名 |
| 82 | `express_delivery_customer` | text | 首页弹窗开关 |
| 83 | `sms_dxb_username` | text | 首页弹窗底图 |
| 84 | `sms_dxb_password` | text/password | 首页弹窗内容 |
| 85 | `sms_dxb_sign` | text | 首页弹窗英文内容 |
| 86 | `is_open_index_pop` | radio | 首页弹窗 Español LATAM 内容 |
| 87 | `is_open_index_pop` | radio | 奖励余额比例 |
| 88 | `pkinteger` | text | 满减配置 |
| 89 | `interger2` | text | 比例配置 |
| 90 | `interger2_bili` | text | B面开启条件-消费流水值 |
| 91 | `ab_consumption_value` | text |  |
| 92 | `system_notice` | textarea |  |
| 93 | `system_notice_en` | textarea |  |
| 94 | `system_notice_es` | textarea |  |
| 95 | `app_alipay_rsaPublicKey` | textarea |  |
| 96 | `app_alipay_rsaPublicKey2` | textarea |  |
| 97 | `h5_alipay_rsaPublicKey` | textarea |  |
| 98 | `is_open_index_pop_content` | textarea |  |
| 99 | `is_open_index_pop_content_en` | textarea |  |
| 100 | `is_open_index_pop_content_es` | textarea |  |

> 字段数 100，标签数 90

## 海外/国际化配置（84 字段）

来源：`admin_general_overseas.html`

| # | 字段名 | 类型 | 中文标签 |
|---|---|---|---|
| 1 | `default_locale` | text | 站点模式 |
| 2 | `supported_locales` | text | 默认语言 |
| 3 | `default_currency` | text | 支持语言 |
| 4 | `supported_currencies` | text | 默认币种 |
| 5 | `currency_symbol` | text | 支持币种 |
| 6 | `country_code` | text | 币种符号 |
| 7 | `country` | text | 国家码 |
| 8 | `timezone` | text | 国家 |
| 9 | `payment_methods` | text | 时区 |
| 10 | `stripe_enabled` | checkbox | 支付方式 |
| 11 | `balance_enabled` | checkbox | 支付开关 |
| 12 | `paypal_enabled` | checkbox | Stripe密钥 |
| 13 | `wechat_pay_enabled` | checkbox | Webhook密钥 |
| 14 | `alipay_enabled` | checkbox | Stripe币种 |
| 15 | `juhepay_enabled` | checkbox | 成功跳转 |
| 16 | `heepay_enabled` | checkbox | 取消跳转 |
| 17 | `balance_pay_enabled` | text | PayPal Client ID |
| 18 | `stripe_secret_key` | text/password | PayPal Secret |
| 19 | `stripe_webhook_secret` | text/password | PayPal环境 |
| 20 | `stripe_currency` | text | PayPal币种 |
| 21 | `stripe_success_url` | text | PayPal H5域名 |
| 22 | `stripe_cancel_url` | text | PayPal成功跳转 |
| 23 | `paypal_client_id` | text | PayPal取消跳转 |
| 24 | `paypal_client_secret` | text/password | Mock Payment |
| 25 | `paypal_currency` | text | Mock Secret |
| 26 | `paypal_h5_url` | text | Google Client ID |
| 27 | `paypal_success_url` | text | Google Secret |
| 28 | `paypal_cancel_url` | text | Google Redirect URI |
| 29 | `payment_mock_enabled` | checkbox | PayPal Webhook ID |
| 30 | `payment_mock_secret` | text/password | 登录方式 |
| 31 | `google_client_id` | text | 地址模式 |
| 32 | `google_client_secret` | text/password | 默认国家码 |
| 33 | `google_redirect_uri` | text | 总开关 |
| 34 | `paypal_webhook_id` | text | GA Measurement ID |
| 35 | `email_login_enabled` | checkbox | Meta Pixel ID |
| 36 | `google_login_enabled` | checkbox | TikTok Pixel ID |
| 37 | `apple_login_enabled` | checkbox | 合规开关 |
| 38 | `phone_login_enabled` | checkbox | 功能开关 |
| 39 | `wechat_login_enabled` | checkbox | 禁用国家 |
| 40 | `address_default_country_code` | text | 只浏览国家 |
| 41 | `tracking_enabled` | checkbox | 限制国家 |
| 42 | `google_analytics_enabled` | checkbox | 最低年龄 |
| 43 | `meta_pixel_enabled` | checkbox | 年龄提示 |
| 44 | `tiktok_pixel_enabled` | checkbox | 年龄提示英文 |
| 45 | `google_analytics_id` | text | 年龄提示西语 |
| 46 | `meta_pixel_id` | text | 年龄弹窗 |
| 47 | `tiktok_pixel_id` | text | 年龄弹窗英文 |
| 48 | `age_gate_enabled` | checkbox | 年龄弹窗西语 |
| 49 | `loot_box_notice_enabled` | checkbox | 风险提示 |
| 50 | `show_probability` | checkbox | 风险提示英文 |
| 51 | `require_age_confirm_before_purchase` | checkbox | 风险提示西语 |
| 52 | `require_purchase_confirm` | checkbox | 概率说明 |
| 53 | `allow_blind_box_purchase` | checkbox | 概率说明英文 |
| 54 | `allow_balance_recharge` | checkbox | 概率说明西语 |
| 55 | `allow_coupon` | checkbox | 支付确认文案 |
| 56 | `allow_prize_exchange` | checkbox | 支付确认英文 |
| 57 | `allow_gift_transfer` | checkbox | 支付确认西语 |
| 58 | `allow_invite_commission` | checkbox | 支付协议Key |
| 59 | `blocked_country_codes` | text | 玩法协议Key |
| 60 | `view_only_country_codes` | text | 充值协议Key |
| 61 | `restricted_country_codes` | text |  |
| 62 | `min_age` | text |  |
| 63 | `age_gate_notice_text` | text |  |
| 64 | `age_gate_notice_text_en` | text |  |
| 65 | `age_gate_notice_text_es` | text |  |
| 66 | `purchase_confirm_text` | text |  |
| 67 | `purchase_confirm_text_en` | text |  |
| 68 | `purchase_confirm_text_es` | text |  |
| 69 | `payment_agreement_keyword` | text |  |
| 70 | `play_rule_keyword` | text |  |
| 71 | `recharge_agreement_keyword` | text |  |
| 72 | `age_gate_modal_text` | textarea |  |
| 73 | `age_gate_modal_text_en` | textarea |  |
| 74 | `age_gate_modal_text_es` | textarea |  |
| 75 | `loot_box_notice_text` | textarea |  |
| 76 | `loot_box_notice_text_en` | textarea |  |
| 77 | `loot_box_notice_text_es` | textarea |  |
| 78 | `probability_notice_text` | textarea |  |
| 79 | `probability_notice_text_en` | textarea |  |
| 80 | `probability_notice_text_es` | textarea |  |
| 81 | `site_mode` | select |  |
| 82 | `paypal_env` | select |  |
| 83 | `address_mode` | select |  |

> 字段数 83，标签数 60

## 安全防护配置

来源：`admin_security_protect_settings.html`

| # | 字段名 | 类型 | 中文标签 |
|---|---|---|---|
| 1 | `observe_mode` | radio | 运行模式 |
| 2 | `observe_mode` | radio | 启用签名 |
| 3 | `sign_enabled` | checkbox | 签名密钥 |
| 4 | `sign_secret` | text | 时间容差 |
| 5 | `sign_timestamp_tolerance` | text | Nonce有效期 |
| 6 | `sign_nonce_ttl` | text | 启用频控 |
| 7 | `rate_limit_enabled` | checkbox | 单IP限制 |
| 8 | `rate_ip_window` | text | 单用户限制 |
| 9 | `rate_ip_limit` | text | 下单频率 |
| 10 | `rate_uid_window` | text | 开盒频率 |
| 11 | `rate_uid_limit` | text | 新号判定 |
| 12 | `rate_pay_window` | text | 新号下单 |
| 13 | `rate_pay_limit` | text | 新号开盒 |
| 14 | `rate_open_window` | text | 启用风控 |
| 15 | `rate_open_limit` | text | 风控模式 |
| 16 | `new_user_hours` | text | 复核分 |
| 17 | `new_user_pay_limit` | text | 拦截分 |
| 18 | `new_user_open_limit` | text | 拒付加分 |
| 19 | `payment_risk_enabled` | checkbox | 大额阈值 |
| 20 | `payment_risk_observe_mode` | radio | 新用户时长 |
| 21 | `payment_risk_observe_mode` | radio | 新号金额 |
| 22 | `payment_risk_review_score` | text | 统计窗口 |
| 23 | `payment_risk_block_score` | text | 订单次数 |
| 24 | `payment_risk_prior_chargeback_score` | text | 累计金额 |
| 25 | `payment_risk_high_amount` | text | 启用熔断 |
| 26 | `payment_risk_new_user_hours` | text | 大奖等级 |
| 27 | `payment_risk_new_user_amount` | text | 30分钟阈值 |
| 28 | `payment_risk_velocity_window` | text | 24小时阈值 |
| 29 | `payment_risk_velocity_count` | text | 自动冻结 |
| 30 | `payment_risk_velocity_amount` | text | 消费预警 |
| 31 | `circuit_breaker_enabled` | checkbox | UID白名单 |
| 32 | `circuit_prize_levels` | text | IP白名单 |
| 33 | `circuit_prize_count_30min` | text |  |
| 34 | `circuit_prize_count_24h` | text |  |
| 35 | `circuit_auto_freeze` | checkbox |  |
| 36 | `circuit_spend_alert_amount` | text |  |
| 37 | `whitelist_uids` | text |  |
| 38 | `whitelist_ips` | text |  |

> 字段数 38，标签数 32
