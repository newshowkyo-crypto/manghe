# V6MAX 素材采集器

可复用、可恢复、可审计的素材采集与发布工具。支持多来源发现、安全下载、真实转码、内容去重、断点恢复和隔离应用。

## 功能特性

- **多来源发现**：source_goods.json、odds_all.json、H5探查结果、H5源码、后台数据库
- **安全下载**：主机白名单、速率限制、超时控制、文件大小限制、魔数校验、Content-Type交叉验证
- **真实转码**：WebP转换、多尺寸派生图、SVG安全栅格化
- **内容去重**：SHA-256内容hash，相同内容只保留一份
- **断点恢复**：增量manifest保存，中断后可恢复，损坏文件自动重新下载
- **隔离应用**：数据库备份、dry-run预览、隔离验证、变更清单
- **实体追溯**：完整的source_file → entity_type → entity_id → field追溯链

## 快速开始

```bash
# 安装依赖
cd src/collector
npm install

# 发现素材
node cli.js discover

# 采集素材
node cli.js collect --run 2024-01-01T00-00-00

# 验证已下载素材
node cli.js verify --run 2024-01-01T00-00-00

# 生成映射计划
node cli.js plan-apply --run 2024-01-01T00-00-00

# Dry-run预览应用
node cli.js apply --run 2024-01-01T00-00-00 --dry-run

# 正式应用映射
node cli.js apply --run 2024-01-01T00-00-00

# 更新image_map
node cli.js update-image-map --run 2024-01-01T00-00-00
```

## 命令说明

### discover

发现所有素材URL，生成discovery.json。

```bash
node cli.js discover [--run-id <id>] [--config <path>]
```

**选项：**
- `--run-id <id>`：指定运行ID（默认：当前时间戳）
- `--config <path>`：指定配置文件路径

**输出：**
- `assets/runs/<run-id>/discovery.json`：发现记录

### collect

下载素材，支持断点恢复、转码、去重。

```bash
node cli.js collect --run <run-id> [--config <path>]
```

**选项：**
- `--run <run-id>`：运行ID或完整路径
- `--config <path>`：指定配置文件路径

**输出：**
- `assets/runs/<run-id>/downloads/`：原始下载文件
- `assets/runs/<run-id>/derivatives/`：派生图
- `assets/runs/<run-id>/manifest.json`：采集清单

**特性：**
- 每10条记录增量保存manifest
- 自动跳过已下载且hash匹配的记录
- 损坏文件自动重新下载
- 下载成功后自动转换为WebP并发布到assets/images

### verify

验证已下载素材的完整性。

```bash
node cli.js verify --run <run-id>
```

**输出：**
- `assets/runs/<run-id>/verify-report.json`：验证报告

### plan-apply

生成映射计划（dry-run模式，不修改数据库）。

```bash
node cli.js plan-apply --run <run-id>
```

**输出：**
- `assets/runs/<run-id>/plan.json`：映射计划

### apply

安全应用映射到数据库。

```bash
node cli.js apply --run <run-id> [--dry-run] [--db <path>]
```

**选项：**
- `--dry-run`：仅预览，不修改数据库
- `--db <path>`：指定数据库路径（默认：database/v6max.db）

**流程：**
1. 备份数据库（非dry-run模式）
2. 应用映射计划
3. 生成变更清单
4. 隔离库验证（非dry-run模式）

**输出：**
- `assets/runs/<run-id>/backups/`：数据库备份
- `assets/runs/<run-id>/change-list.json`：变更清单

### update-image-map

更新image_map.json映射。

```bash
node cli.js update-image-map --run <run-id> [--dry-run]
```

## 配置文件

默认配置文件：`collector.config.json`

```json
{
  "projectRoot": "../..",
  "outputDir": "assets/runs",
  "assetsDir": "assets",
  "sources": {
    "source_goods": "assets/data/source_goods.json",
    "odds_all": "assets/data/odds_all.json",
    "image_map": "assets/data/image_map.json"
  },
  "download": {
    "concurrency": 4,
    "timeout": 30000,
    "maxFileSize": 10485760,
    "retryAttempts": 3,
    "retryDelay": 1000,
    "rateLimitPerHost": 10,
    "rateLimitInterval": 1000,
    "allowedHosts": [
      "mhsc88.oss-cn-beijing.aliyuncs.com",
      "huixinyunmh.oss-cn-beijing.aliyuncs.com",
      "image.99blog.cn",
      "aldmh.oss-cn-beijing.aliyuncs.com",
      "v6maxinth5.68api.cn"
    ],
    "blockedHosts": [
      "dbchj.oss-cn-beijing.aliyuncs.com"
    ]
  },
  "placeholder": {
    "enabled": true,
    "path": "assets/placeholders/missing.svg"
  },
  "derivative": {
    "widths": [200, 400, 800],
    "format": "webp",
    "quality": 85
  }
}
```

## 数据来源

### 1. source_goods.json

奖品、等级、盒子的图片URL。

- 实体类型：goods、odds、box、global
- 字段：goods_image、image、image_bg、lottery_bg、cover_image

### 2. odds_all.json

概率配置中的图片URL。

- 实体类型：odds
- 字段：image、image_bg、lottery_bg

### 3. H5探查结果

从H5页面DOM和网络请求中提取的图片。

- 实体类型：h5_dom、h5_net
- 来源：src/probe/out/h5/<page>/dom.json、net.json

### 4. H5源码

从H5源码中扫描的静态资源URL。

- 实体类型：h5_static
- 来源：E:/逆向/github/v6max-probe

### 5. 后台数据库

从后台数据库表中提取的图片路径。

- 实体类型：admin_sample
- 表：advert、front_button、sys_config、upload_file、upload_files、agreement、news、blind_box、blind_box_goods

## 实体字段追溯

每条采集记录包含完整的追溯信息：

```json
{
  "source_file": "source_goods.json",
  "source_json_pointer": "/goods/123",
  "entity_type": "goods",
  "entity_id": "123",
  "field": "goods_image",
  "original_url": "https://example.com/image.png",
  "blind_box_id": 5,
  "goods_id": 123,
  "odds_id": 10,
  "local_path": "assets/runs/2024-01-01/downloads/goods-123-goods_image-abc123.jpg",
  "content_sha256": "sha256hash...",
  "status": "downloaded",
  "published_path": "assets/images/ab/abcdef1234567890.webp",
  "published_hash": "sha256hash..."
}
```

## Manifest结构

manifest.json采用schema版本2.0：

```json
{
  "schema_version": "2.0",
  "run_id": "2024-01-01T00-00-00",
  "updated_at": "2024-01-01T00:10:00.000Z",
  "record_count": 500,
  "stats": {
    "total": 500,
    "downloaded": 450,
    "deduped": 30,
    "failed": 20,
    "unique_content": 420
  },
  "records": [...]
}
```

## 测试

```bash
# 运行完整测试套件
npm test

# 运行HTTP模块测试
node --test test/http.test.js

# 运行验收测试
node --test test/collector-acceptance.test.js
```

## 安全约束

- 仅下载白名单主机的文件
- 验证文件魔数与Content-Type交叉验证
- 最大文件大小限制（默认10MB）
- 速率限制（默认每主机10请求/秒）
- 超时控制（默认30秒）
- 自动重试与退避（默认3次）

## 输出目录结构

```
assets/runs/<run-id>/
├── discovery.json          # 发现记录
├── manifest.json           # 采集清单
├── plan.json               # 映射计划
├── change-list.json        # 变更清单
├── verify-report.json      # 验证报告
├── downloads/              # 原始下载文件
├── derivatives/            # 派生图
└── backups/                # 数据库备份
```

## 依赖

- Node.js >= 18
- sharp >= 0.33.5
- better-sqlite3 >= 13.0.3

## 许可

MIT
