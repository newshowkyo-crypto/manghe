# 素材采集与填充规格

> 目标：从目标站抓取图片、配置、词条、盲盒数据、概率版本，自动填充进本地数据库，
> 让复刻系统开箱即有真实可看的素材与数据。

## 一、素材来源

| 来源 | 数量 | 说明 |
|---|---|---|
| H5 67 页引用图片 | **814** 张 | 已从 `out/h5/*/dom.json` 提取全部 `src` |
| 后台配置 OSS 图 | 30+ 张 | logo / 分享图 / 图标 / 背景 / 二维码 |
| 44 条盲盒记录 | 每条含封面图 + 奖品图 | `admin_pages/盲盒列表.html` |
| 33 条概率版本 | 内嵌快照含奖品图 | `admin_pages/admin_compliance_probability_version.html` |

## 二、采集管线

```
[1] 提取 URL      harvest.mjs 已产出 → assets/raw/urls.json
[2] 批量下载     并发 8 · 重试 3 · 指数退避 · 按内容哈希去重
[3] 格式转换     → WebP（质量 82）+ 保留原图
[4] 多尺寸派生   缩略图 200 / 卡片 400 / 原图（懒加载 srcset）
[5] 写入本地     assets/images/<sha2[0:2]>/<sha2>.webp
[6] 重写引用     DB 字段存本地相对路径
[7] upsert 入库  盲盒 / 奖品 / 配置 / 广告位
```

## 三、图片处理规范

| 项 | 规格 |
|---|---|
| 主格式 | WebP q82（目标现代浏览器覆盖率足够；无 WebP 时回退原图） |
| 保留原图 | `assets/images/orig/<sha2>.<ext>` |
| 派生尺寸 | 200w / 400w / 800w 三档 |
| 命名 | SHA-256 前 64 位，两级目录 `xx/xxxx...` |
| 去重 | 按内容 SHA-256，跨 URL 复用 |
| 占位图 | 统一 `#F5F7FF` 底 + 目标站风格灰色图标 |
| 版权 | 仅用于本地复刻研究；上线前替换自有素材 |

## 四、数据填充（upsert）

### 4.1 站点配置
来源 `admin_general_website.html`（90 字段）+ `admin_general_overseas.html`（84 字段）
→ `sys_config` 表，key 与原站**完全同名**，value 取实测值。
密码/密钥类字段（`*_key`、`*_secret`、`appid`、`privateKey`）**一律置空**。

### 4.2 盲盒
来源 `admin_pages/盲盒列表.html`（44 条）
→ `blind_box` 表，字段直映射；图片 URL 转本地路径。
`buy_data` 内嵌 JSON 原样保留。

### 4.3 概率分组与奖品
从盲盒记录的 `odds_group_id` 反查概率分组 → 奖品明细。

### 4.4 概率版本
来源 `admin_compliance_probability_version.html`（33 条）
→ `probability_version` 表，`snapshot_data` 原样存 JSON，
`snapshot_hash` 保留原站 SHA-256（同时校验本地重算值是否一致）。

### 4.5 词条
来源 `src/probe/locales/*.json`（5 语言 × 1318 键）
→ 写入 `src/h5/src/locales/` 作为 vue-i18n 消息源。

## 五、防护与合规

1. **只读采集**：采集器只做 GET，不向目标站提交任何写操作
2. **限速**：每主机 4 并发，请求间隔 ≥120ms
3. **不采集用户数据**：不请求需要登录态的个人数据接口
4. **凭据不落盘**：cookie 仅在内存，采集器不写日志
5. **素材标注**：`upload_file` 表加 `source='replica'` 标记，便于批量替换自有素材

## 六、目录产物

```
E:\逆向\1\assets\
├── raw\urls.json           全部图片 URL 去重清单
├── images\
│   ├── orig\               原图
│   └── <xx>\<sha>.webp     派生图
├── data\
│   ├── blind_boxes.json    44 条盲盒
│   ├── probability.json    33 条概率版本
│   ├── site_config.json    174 个配置字段
│   └── overseas_config.json
└── locales\                5 语言词表副本
```
