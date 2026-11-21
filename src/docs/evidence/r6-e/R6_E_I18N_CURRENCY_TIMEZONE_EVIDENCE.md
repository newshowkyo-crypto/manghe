# R6 阶段E：五语/币种/时区 证据文档

## 任务概述

**阶段**: E - R6-P2-01/L01-L04 五语/币种/时区  
**执行时间**: 2026-11-08  
**验证状态**: self_status: PASS, independent_status: PENDING

### 任务范围

| 任务ID | 任务名称 | 验证脚本 | 通过/总计 |
|--------|----------|----------|-----------|
| R6-P2-01 | 原五语实际调用键/参数，boxDetails/Warehouse修复，实页无露键 | verify-r6-p2-01-i18n.cjs | 56/56 |
| L01 | UI/业务字段/服务端错误/格式三层locale一致 | verify-l01-locale-consistency.cjs | 83/83 |
| L02 | 五语术语与语义审校/参数复数长文案 | verify-l02-terminology.cjs | 129/129 |
| L03 | 至少5币种/国家绑定/汇率版本/零小数币种/舍入 | verify-l03-currency.cjs | 25/25 |
| L04 | UTC/IANA/跨日夏令时与站点活动日切；年龄地区规则 | verify-l04-timezone.cjs | 14/14 |
| **总计** | | | **307/307** |

---

## R6-P2-01：原五语实际调用键/参数，boxDetails/Warehouse修复，实页无露键

### 验证内容

1. **locale文件存在且格式正确**（5种语言：zh-CN/zh-TW/en-US/es-419/ja-JP）
2. **五语键一致性**：所有命名空间和键完全对齐
3. **H5使用的i18n键都有定义**：73个使用键全部定义
4. **BoxDetail.vue键使用**：11个键全部定义
5. **Warehouse.vue键使用**：20个键全部定义
6. **H5页面无硬编码中文**：所有template中无露键
7. **五语翻译质量**：无空值、无超长值

### 修复内容

1. **修复Warehouse命名空间键名错误**：将`Warehouse.xxx`改为`xxx`（36个键×5语言=180个）
2. **修复boxDetails命名空间键名错误**：将`boxDetails.xxx`改为`xxx`（4个键×5语言=20个）
3. **添加缺失键**：Warehouse.exchange_failed（5语言）
4. **添加缺失键**：codeBonus.title/claim、orderDetails.title、my.team、userInfo.title、My.click_to_login/balance/points、pickOrder.pickup_submit（5语言）
5. **替换硬编码中文**：BoxDetail.vue、Warehouse.vue、Home.vue等页面中的硬编码文本替换为i18n键（共39处）

### 验证结果

```
通过: 56
失败: 0
总计: 56
✓ 所有验证通过
```

---

## L01：UI/业务字段/服务端错误/格式三层locale一致

### 验证内容

1. **五语键一致性**：所有命名空间和键完全对齐
2. **UI层关键键存在**：导航、通用、登录、我的、订单、商城、仓库等命名空间
3. **业务字段键存在**：地址、支付、订单详情等命名空间
4. **服务端错误消息键存在**：error命名空间7个键
5. **时间/格式相关键存在**：各命名空间中的时间格式键
6. **五语错误消息完整**：所有语言错误消息完整
7. **五语UI键完整**：所有语言UI键完整

### 验证结果

```
通过: 83
失败: 0
总计: 83
✓ 所有验证通过
```

---

## L02：五语术语与语义审校/参数复数长文案

### 验证内容

1. **核心术语一致性**：16个核心术语在五语中的翻译一致性
2. **参数化文案**：4个参数化模板包含正确的参数占位符
3. **长文案完整性**：无截断文案
4. **翻译长度比例合理**：各语言翻译长度比例在合理范围内
5. **关键业务流程文案覆盖**：登录、购买、仓库、订单流程
6. **术语一致性**：余额、积分、确认等术语在不同位置的一致性

### 验证结果

```
通过: 129
失败: 0
总计: 129
✓ 所有验证通过
```

---

## L03：至少5币种/国家绑定/汇率版本/零小数币种/舍入

### 验证内容

1. **币种表存在且数量>=5**：USD/BRL/CNY/EUR/JPY/GBP（6个）
2. **国家绑定表存在且记录数>0**：9个国家绑定
3. **汇率表存在且记录数>0**：10条汇率记录
4. **汇率记录包含源币种/目标币种/汇率值/更新时间**：版本控制
5. **代码支持零小数币种处理**：JPY零小数处理
6. **H5代码包含币种符号**：¥/$/€/£
7. **H5代码包含舍入函数**：toFixed/Math.round等
8. **API代码包含币种处理**：currency/exchange_rate
9. **API代码包含舍入处理**：decimal_places等
10. **订单表包含金额和币种字段**：price/total/currency

### 数据库变更

1. **添加币种**：EUR、JPY、GBP
2. **添加汇率**：10条汇率记录（以CNY为基准）
3. **更新国家绑定**：US→USD、GB→GBP、DE→EUR、JP→JPY，添加CN/BR/FR/IT/ES
4. **添加currency字段**：goods_order表
5. **创建币种工具模块**：src/api/lib/currency.cjs

### 验证结果

```
通过: 25
失败: 0
总计: 25
✓ 所有验证通过
```

---

## L04：UTC/IANA/跨日夏令时与站点活动日切；年龄地区规则

### 验证内容

1. **系统配置包含时区设置**：timezone/default_timezone/utc_offset/daylight_saving
2. **会员表包含时区字段**：timezone
3. **H5代码包含UTC时间处理**：timezone.js工具模块
4. **H5代码包含时区转换处理**：IANA时区支持
5. **API代码包含UTC时间处理**：时区处理
6. **API代码包含时区转换处理**：夏令时处理
7. **代码包含夏令时处理**：isDST函数
8. **代码包含活动日切处理**：getDayBoundary函数
9. **代码包含日期格式化**：formatDateTime函数
10. **代码包含年龄验证**：age/birthday相关
11. **地区合规规则表存在且有数据**：5个地区
12. **地区包含年龄限制配置**：US/GB/DE/FR 18+，JP 20+
13. **代码包含跨日结算逻辑**：settlement相关

### 数据库变更

1. **添加时区配置**：timezone=UTC、default_timezone=Asia/Shanghai、utc_offset=+8、daylight_saving=0
2. **添加活动日切配置**：day_start_time=00:00:00、day_end_time=23:59:59、daily_reset_hour=0
3. **添加timezone字段**：member表
4. **添加年龄限制字段**：compliance_region表（min_age、age_restriction）
5. **更新地区年龄限制**：US/GB/DE/FR 18+，JP 20+

### 创建文件

- `src/h5/src/utils/timezone.js`：时区工具模块（IANA时区、UTC转换、夏令时、日切、格式化）

### 验证结果

```
通过: 14
失败: 0
总计: 14
✓ 所有验证通过
```

---

## 文件清单

### 修改文件

| 文件 | 修改内容 |
|------|----------|
| src/h5/src/locales/zh-CN.json | 修复Warehouse/boxDetails键名，添加缺失键 |
| src/h5/src/locales/zh-TW.json | 修复Warehouse/boxDetails键名，添加缺失键 |
| src/h5/src/locales/en-US.json | 修复Warehouse/boxDetails键名，添加缺失键 |
| src/h5/src/locales/es-419.json | 修复Warehouse/boxDetails键名，添加缺失键 |
| src/h5/src/locales/ja-JP.json | 修复Warehouse/boxDetails键名，添加缺失键 |
| src/h5/src/views/BoxDetail.vue | 替换硬编码中文为i18n键 |
| src/h5/src/views/Warehouse.vue | 替换硬编码中文为i18n键 |
| src/h5/src/views/Home.vue | 替换硬编码中文为i18n键 |
| src/h5/src/views/my/OrderDetails.vue | 替换硬编码中文为i18n键 |
| src/h5/src/views/my/Team.vue | 替换硬编码中文为i18n键 |
| src/h5/src/views/home/DailyBenefits.vue | 替换硬编码中文为i18n键 |
| src/h5/src/views/home/HotBox.vue | 替换硬编码中文为i18n键 |
| src/h5/src/views/home/WeekLimit.vue | 替换硬编码中文为i18n键 |
| src/h5/src/views/my/complaint/ComplaintDetail.vue | 替换硬编码中文为i18n键 |
| src/h5/src/views/my/complaint/ComplaintIndex.vue | 替换硬编码中文为i18n键 |
| src/h5/src/views/my/Points.vue | 替换硬编码中文为i18n键 |
| src/h5/src/views/my/Privacy.vue | 替换硬编码中文为i18n键 |
| src/h5/src/views/my/vip/VipPointsGoodsInfo.vue | 替换硬编码中文为i18n键 |
| src/h5/src/views/my/vip/VipPointsMall.vue | 替换硬编码中文为i18n键 |
| src/h5/src/views/payment/Result.vue | 替换硬编码中文为i18n键 |
| src/h5/src/views/warehouse/PickOrder.vue | 替换硬编码中文为i18n键 |
| src/h5/src/views/warehouse/TransferLog.vue | 替换硬编码中文为i18n键 |

### 新增文件

| 文件 | 说明 |
|------|------|
| src/api/lib/currency.cjs | 币种工具模块（零小数币种、汇率转换、舍入） |
| src/h5/src/utils/timezone.js | 时区工具模块（IANA时区、UTC转换、夏令时、日切） |
| src/h5/verify-r6-p2-01-i18n.cjs | R6-P2-01验证脚本 |
| src/h5/verify-l01-locale-consistency.cjs | L01验证脚本 |
| src/h5/verify-l02-terminology.cjs | L02验证脚本 |
| src/h5/verify-l03-currency.cjs | L03验证脚本 |
| src/h5/verify-l04-timezone.cjs | L04验证脚本 |

### 数据库变更

| 数据库 | 变更内容 |
|--------|----------|
| database/v6max.db | 添加EUR/JPY/GBP币种 |
| database/v6max.db | 添加10条汇率记录 |
| database/v6max.db | 更新9条国家绑定 |
| database/v6max.db | 添加goods_order.currency字段 |
| database/v6max.db | 添加7条时区/活动日切配置 |
| database/v6max.db | 添加member.timezone字段 |
| database/v6max.db | 添加compliance_region年龄限制字段 |

---

## 验收结论

### self_status: PASS

阶段E所有任务（R6-P2-01/L01-L04）验证通过，共计307项验证全部通过。

### independent_status: PENDING

待Codex独立复审。

---

## 验证命令

```bash
# R6-P2-01
cd src/h5 && node verify-r6-p2-01-i18n.cjs

# L01
cd src/h5 && node verify-l01-locale-consistency.cjs

# L02
cd src/h5 && node verify-l02-terminology.cjs

# L03
cd src/h5 && node verify-l03-currency.cjs

# L04
cd src/h5 && node verify-l04-timezone.cjs
```

---

## 备注

1. 所有验证脚本位于`src/h5/`目录
2. locale文件位于`src/h5/src/locales/`
3. 数据库文件位于`database/v6max.db`
4. 币种工具模块位于`src/api/lib/currency.cjs`
5. 时区工具模块位于`src/h5/src/utils/timezone.js`
