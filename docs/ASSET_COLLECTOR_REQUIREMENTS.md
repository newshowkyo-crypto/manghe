> 当前交接校准（2026-11-08，R6 v2）：本页为历史需求/交付记录，不代表当前通过。当前唯一入口为 [CATPAW_LOOP_PROMPT.md](CATPAW_LOOP_PROMPT.md)，实际状态见 [PROJECT_COMPLETION_R6.md](PROJECT_COMPLETION_R6.md) 和 [ACCEPTANCE_MATRIX_R6.md](ACCEPTANCE_MATRIX_R6.md)。本轮范围见 [CATPAW_LOCAL_SCOPE.md](CATPAW_LOCAL_SCOPE.md)，不自动执行历史远程登录/采集命令；原五语、扩展语言与RTL等需求均已迁入当前台账，不以旧键数、缺陷或全绿声明代替新事实。

# 素材采集器与素材保真验收要求（2026-11-08）

负责人：Catpaw。状态：待实现与实测；已有 `src/api/harvest-assets.js` 不能作为本项完成证据。本规格与最新 CODEX_AUDIT_REPORT.md、CATPAW_LOOP_PROMPT.md 一起执行。

## 必须先解决的真实问题

- 原采集器仅遍历 source_goods.json.imageUrls 的230个URL，未覆盖全部页面、广告、按钮、背景、等级和站点素材。
- 原脚本按URL哈希命名、下载字节直接保存为.webp，没有实际转码；不是内容去重或多尺寸管线。
- `fix-image-paths-v2.js` 以同目录第一个文件替换缺图。这会让错误图片“存在”，必须停用这种修复规则；保留脚本和旧数据作为证据。
- 2026-11-08审查：500个奖品中380条当前图片字节不同于原素材映射文件；抽查918/917/916/915/914/913已确认配错商品图片。新采集器必须恢复正确关联，而非只将缺图数降为0。
- 不得删除数据库、原图、旧映射、采集失败记录或探查文件，不得重写原版概率快照来替换URL。

## 建议实现位置和接口

建立 `src/collector/`，与API运行服务分离，Node22脚本可独立使用。可复用现有库，但必须审查旧路径拼接、格式识别和覆盖逻辑。

实现下面的CLI（这些命令是待交付接口，不表示已经存在）：

```powershell
cd E:/逆向/1/src/collector
npm run discover -- --config collector.config.json --out ../../assets/runs/<run-id>/discovery.json
npm run collect -- --manifest ../../assets/runs/<run-id>/discovery.json --resume --concurrency 4
npm run verify -- --run ../../assets/runs/<run-id> --check-http
npm run plan-apply -- --run ../../assets/runs/<run-id> --db <只读待映射数据库>
npm run apply -- --plan <明确映射变更清单> --db <先用测试库验证的目标库>
npm test
```

支持 `--dry-run`、输入/输出目录、超时、每主机并发、重试次数、速率、恢复、只重试失败、分类过滤。配置不得固定为开发者盘符；从项目根解析。

默认只发现和下载，不直接改业务库。应用映射前自动备份并生成变更清单，先在隔离库验证；不通过“移动/删除旧素材”实现整理。

## 发现来源与覆盖矩阵

1. `assets/data/source_goods.json`：500奖品、53源盒及其原URL、odds_id、等级与背景字段。
2. `assets/data/odds_all.json`：等级图、背景图、lottery_bg等。
3. `src/probe/out/h5/*/{dom.json,net.json}`：img/srcset、CSS background-image、公开API响应图片字段。
4. `E:/逆向/github/v6max-probe/h5.js`、`chunks/`：明确静态资源引用、字体、图标、音效、动画素材；只读解析。
5. 已有后台样本：广告、按钮、logo、站点配置、玩法布局图。只解析展示字段，不采集密钥或用户资料。
6. 对确需新发现的公开API，仅执行GET、限速和缓存。不能访问私人用户数据接口，不能向源站下单/发奖/修改配置。

输出每类 source_count、discovered、unique_url、downloaded、deduped、placeholder、forbidden、not_found、invalid_type、failed、unverified。分母必须来自本次发现结果，不能直接把历史“814张”当作当前全量。

## 清单与可追溯关联

每次运行写入 `assets/runs/<run-id>/`，保留discovery、manifest、failures、summary、mapping-plan和验证结果。建议manifest版本化JSON/JSONL。

每条记录至少包含：

```text
schema_version / run_id / source_file / source_json_pointer
entity_type / entity_id / field / original_url / resolved_url
http_status / status / error_class / attempts / fetched_at
response_content_type / detected_format / content_length
content_sha256 / width / height / local_original / derivatives[]
placeholder / replacement_reason / verified / source_evidence
```

canonical展示映射：`原URL -> 对应原图内容hash -> 正确派生图 -> /assets/...`。实体字段必须保留自己的原URL关联；不同奖品合法共用同一原URL时可以去重。禁止按目录首文件、相同basename、相似标题或猜测桶地址自动替换。

URL中的凭据、签名、token、cookie不得输出到日志、报告或提交文件。若URL必须依赖有效会话，标记该依赖并停在此资源；继续处理其他公开素材。配置本地凭据文件不得提交。

## 下载、格式和安全

- 主机白名单、仅http/https；检查重定向与解析后的目标，禁止读取本机/内网地址或任意文件路径。
- 设置请求超时、最大响应字节、图片尺寸上限；流式下载，失败删除的只能是本次未完成临时文件，不能删除历史原图。
- 每主机并发和请求间隔可配置；429遵守Retry-After，5xx/网络中断退避重试；403/404记录状态，不反复轰炸。
- 403表示无法访问，不能绕过访问限制。仅当原始证据明确给出合法替代资源时采用，并单独记录替代关系；占位图不计原图恢复。
- 同时核验响应Content-Type和真实文件格式/解码结果；HTTP200返回HTML、损坏文件、伪装图片都进入失败或隔离清单。
- 真正执行WebP转码，原图按真实扩展名保留；生成200/400/800w等派生尺寸且不无意义放大。SVG/字体/动画按类型处理，不能把任意字节改名.webp；SVG默认隔离审查或安全栅格化。
- 按实际内容SHA256去重。写临时文件后原子发布；清单增量保存，崩溃恢复不能把半文件标成成功。
- 只清理与当前run绑定且位于配置根内的临时产物；不得递归清理历史assets或覆盖已有源证据。

## 素材恢复与服务接入

- 从原版entity+field+URL恢复本地展示映射，先备份被污染字段；逐项输出old_path/new_path/source_url/hash。
- 正式字段统一为 `/assets/...`，避免`assets/images/assets/images/`重复前缀、hash分片截断和页面相对路径漂移。
- API、H5、Admin采用同一资源根或验证过的发布同步策略。验证真实图片HTTP200、Content-Type、解码和预期hash；SPA index.html返回200不算图片可用。
- 扫描DB所有展示字段和嵌套JSON/CSS，不遗漏无前导斜杠的路径；区分审计快照中的原URL和实际展示远程URL。
- 500奖品必须逐条核验实体关联与图片内容，不是随机抽图后宣称500条都正确。所有其他资源同样按manifest验证。
- 给后台素材管理提供manifest查询、失败原因、来源和替换状态；不得将只读审计快照改为本地图后重新伪造hash。

## 必须执行的验收

1. 本地HTTP fixture覆盖：正常图片、重复内容、同名异图、伪装MIME、HTML200、403、404、429、5xx、超时、中断、重定向、超大文件、坏图、异常路径。每项有真实断言，测试不得只检查函数存在。
2. 断点恢复：中断一轮再resume，不能丢历史成功/失败记录。
3. 同输入连续运行两次：稳定内容映射；第二次命中有效缓存，不重复写原图，不破坏派生文件和实体关联。
4. 全来源真实采集至少一轮，保留实际命令、起止时间、计数与失败原因；不把fixture结果当成源站采集成功。
5. 在隔离库应用映射，检查500奖品逐条hash/关联，再验证API/H5/Admin HTTP。展示本地悬空路径=0；所有合法未恢复私有资源均有明确本地占位和状态。
6. 重新构建两个前端，浏览器检查首页、盲盒详情、等级、广告、福利、背景和后台图片，输出原版/复刻对照图。
7. 写 `docs/ASSET_COLLECTION_REPORT.md`、可复用README、配置示例和机器可读manifest；命令失败必须非零退出。

只有采集器代码、真实采集记录、可恢复manifest、500条正确映射及三服务验证共同存在，才能勾选“素材采集完成”。有占位图的项目仍需如实注明原图未恢复。

