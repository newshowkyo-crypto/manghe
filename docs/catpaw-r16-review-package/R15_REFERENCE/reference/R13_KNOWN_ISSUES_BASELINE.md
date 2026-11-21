# 已知问题与未完成范围

- **ENV-01 / PARTIAL / S01,R6-P1-05**：74旧入口222负向已过；tests/collector、固定旧账号/破坏清理/旧断言未全审。
  入口：src/api/lib/test-config.js; src/api/scripts; scripts/r13-guard-negative-tests.cjs

- **GAME-01 / OPEN / B01,R6-P1-02**：一番赏changeBox原版是箱号列表选择返回，当前实现误作奖品兑换并调用不存在接口。
  入口：src/h5/src/views/gameplay/YfsChangeBox.vue; local cached public changeBox chunk

- **GAME-02 / MITIGATED_NOT_COMPLETE / B01**：锁箱/队列/愿望卡/碰撞/批次列表/挑战人数共12端点原假成功现明确501，全部专用状态与规则仍需实现。
  入口：src/api/routes/blind_box.js

- **GAME-03 / OPEN / B01,D01**：源admin_boxes.type与运行type/box_type有冲突；逐盒追溯，不能补空盒凑玩法或把所有类型映射普通开奖。
  入口：assets/data/admin_boxes.json; source_goods.json; src/api/routes/box.js

- **GAME-04 / PARTIAL / B01**：福利房真实预约/参与/结算已测，但分配仅显式local_uniform_per_gift_v1模拟，原规则未核实，默认关闭。
  入口：src/api/lib/welfare-room.js

- **GAME-05 / MITIGATED_NOT_COMPLETE / B01,B05**：福利池原无状态参与已改501，前端改读真实pool且不再普通下单；资格/额度/奖励/结算未实现。
  入口：src/api/routes/welfare_pool.js; WelfarePoolDetail.vue

- **GAME-06 / MITIGATED_NOT_COMPLETE / B01,B05**：tower/welfare_pool play_type不再静默普通下单；爬塔独立进度/升降层/保底/排行等仍未闭环。
  入口：src/api/routes/order.js; gameplay/PtDetails.vue; routes/common.js

- **GAME-07 / OPEN / B01,B04,A01**：领主/擂台与排行榜统计/奖励链、币种/时区聚合尚未验证；不能以列表或数量证明规则。
  入口：routes/lord_record.js; ranking.js; rank.js; common.js

- **MONEY-01 / VERIFIED_SUBCASE / B02,B05,L03**：商城199 CNY×2的CNY/JPY、同号/变参/竞争/故障/恢复/刷新及CNY/JPY/KWD UI已过；保留修复。
  入口：lib/shop.js; r13-verify-shop.cjs

- **MONEY-02 / OPEN / B02,B05**：商品券/运费/取消/退款/发货收货/售后与支付回调对账仍不完整。
  入口：routes/pay.js; order-ext.js; shop.js

- **MONEY-03 / MITIGATED_NOT_COMPLETE / B03,B04,B05**：佣金累计/可提/冻结/结算语义未确认；明确拒绝误扣钱包，不等于佣金完成。
  入口：lib/withdrawal.js; views/Withdraw.vue

- **MONEY-04 / PARTIAL / B03,B05**：提现本人银行卡/两入口/冻结/拒绝退回/审核待外部打款已测；绑定解绑、外部打款、本地回调生命周期仍需补。
  入口：lib/withdrawal.js; admin-withdrawal.js

- **MONEY-05 / PARTIAL / B05,D02,L03**：新盲盒订单加入金额/币种/来源/汇率/舍入元数据并验证历史不重算；旧混合商城/盲盒/提现逐行判定迁移未做。
  入口：lib/box-order-contract.js; order-ext.js; SHOP_CONTRACT.md

- **STATE-01 / MITIGATED_NOT_COMPLETE / B05,B06**：旧盲盒取消不退款、无状态直接收货已禁止；真实允许取消/退款与实物履约完整契约仍须原依据。
  入口：routes/order-ext.js; lib/prize-actions.js

- **ADMIN-01 / PARTIAL / R6-P1-07,A01**：嵌套专用视图import退回空组件的空白缺陷已修；93页所有专用动作仍未实测完。
  入口：src/admin/src/router/index.js; registry/pages.js

- **ADMIN-02 / OPEN / A01,A02**：统计/权限树/地区风控/版本审计/投诉审批/富文本/标签/导入批量维护需真实工作流与角色。
  入口：src/admin/src/views; src/api/routes/admin.js; admin-crud.js

- **UI-01 / PARTIAL / V01,V02,V03,R6-P1-04**：67入口截图与已过几条UI链不能证明67全功能/视觉/UX；每页状态与原图测量仍欠。
  入口：H5_67.md; docs/evidence/r13-20261109-103231

- **I18N-01 / OPEN / E01,L01,L02,R6-P2-01**：约843种长英文同文候选需逐键例外/翻译/语义；H5/Admin/业务字段/错误三层、阿语RTL真实验证。
  入口：src/h5/src/locales; src/admin/src; locales-gap evidence

- **ASSET-01 / OPEN / D01,D02,R6-P1-03,C01,C02,C03**：500/53逐字段/来源/版本与全素材映射、三服务实际HTTP解码、collector本地完整故障/缓存/恢复未全闭环。
  入口：assets/data; src/collector; spec/assets/harvest.md

- **EXTEND-01 / OPEN / L03,L04,E02,E03,E04,E05**：国家币种/IANA活动日切、暗色五动画/PWA/多站点/MySQL准备与隔离演练未齐。
  入口：TASK_WORKCARDS.md; reference/BASE_EXECUTION_GUIDE_R7.md

- **QUALITY-01 / PARTIAL / Q01,Q02,Q03**：55单元/184语法/双构建不是全部质量；真实查询/索引/分页/依赖产物/性能同条件对比仍需完成。
  入口：syntax-current.json; api-unit-current.log; TASK_WORKCARDS.md

- **SHIP-01 / OPEN / J01,J02,J03**：最终全业务集成、部署包同源媒体/备份恢复/迁移回滚和唯一FINAL及专项报告未齐。
  入口：EXECUTION_GUIDE.md; FINAL_DELIVERY_REQUIREMENTS.md

父项完整条件以TASK_WORKCARDS和原acceptance为准，不能只修本表就宣称全部完成。
