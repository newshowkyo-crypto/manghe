# 服务端口分配与启动约定

版本：2026-11-08。唯一分配来源：`config/ports.json`。本约定同时适用于Catpaw开发和Codex独立复审。

| 环境 | API | H5 | Admin | 数据 |
|---|---:|---:|---:|---|
| dev 日常开发 | 3000 | 5173 | 5174 | 既有开发数据，审查只读 |
| audit 隔离复审 | 3101 | 5183 | 5184 | 必须显式传入现存隔离库 |
| r6 历史隔离组 | 3300 | 5383 | 5384 | 保留登记，复用前核验身份 |
| r10 历史隔离组 | 3310 | 5393 | 5394 | 保留登记，复用前核验身份 |
| r11 历史隔离组 | 3410 | 5493 | 5494 | 保留登记，复用前核验身份 |
| r11b 历史隔离组 | 3420 | 5503 | 5504 | 保留登记，复用前核验身份 |
| r13 本轮实现自验 | 3440 | 5513 | 5514 | docs/evidence/r13-20261109-103231/ 新一致性副本 |

同一环境最多启动一套。并行第二套先在ports.json新增完整环境组，选择未占用且不与所有已登记组重复的端口，不临时散改某一服务。自动化fixture可用系统分配的临时端口，并将实际值传给所有客户端，不能假定另一个固定端口空闲。

## 启动方式

在项目根目录分别执行（每条一个终端/受控后台进程）：

```powershell
npm run dev:api
npm run dev:h5
npm run dev:admin
```

复审先通过SQLite一致性backup生成新库；这一步不得用直接复制正在写入的db主文件代替。随后：

```powershell
node scripts/start-service.cjs api --profile audit --db E:/逆向/1/docs/<本轮证据目录>/runtime.db
node scripts/start-service.cjs h5 --profile audit --preview
node scripts/start-service.cjs admin --profile audit --preview
```

`--preview`读取各自新build的dist，先构建；省略该标记启动Vite开发模式。根目录`npm run audit:api -- --db <绝对路径>`等价。audit API拒绝缺失路径、相对路径和主库路径；测试者仍须保证传入的库由备份生成，不能使用指向主库的硬链接。

机器默认PATH没有Node时，只对当前终端设置：

```powershell
$env:PATH='C:/Users/Administrator/AppData/Local/hermes/node;D:/dev-tools/Node;'+$env:PATH
```

## 网络与冲突规则

- 启动器从登记表设置PORT、V6_PROFILE、API_PROXY_TARGET、CORS；先检查占用，冲突退出1，明确端口与服务，不自动递增、不杀已有进程。
- H5/Admin均strictPort；axios默认使用同源`/api`、`/admin`，经Vite开发/预览代理访问同组API。可配置VITE_API_BASE_URL/VITE_ADMIN_API_BASE_URL供独立部署；生产反向代理要提供对应路径。
- 仅`/assets/admin|data|h5|images|placeholders|raw|runs|uploads/`目录代理到API。构建产物`/assets/*.js`和CSS必须由前端本地提供，不能被媒体代理截走。
- 遇冲突先用Get-NetTCPConnection查PID并核对服务健康、版本、数据路径与环境。匹配已验证服务可复用；不匹配则调整完整登记组，不以“端口已占用”当作启动成功或测试通过。
- 不提交秘密到端口文件，不把真实密码/Token放在命令行。遗留验收脚本硬编码3000/主库，必须改成显式配置与隔离保护后再裸跑；本轮独立审查使用证据目录内redirect.cjs强制重定向，不能把该包装当作脚本本身已修好。
- 会话结束只停止自己启动且身份已核对的进程。记录环境、端口、PID、DB绝对路径、启动/停止时间和健康结果。

## R6实际验证

本轮audit三服务3101/5183/5184均返回HTTP200；重复启动audit API返回EADDRINUSE/exit1，原服务仍正常。现有dev API3000未停止。构建、浏览器登录/购买/开奖/后台登录及媒体代理验证见`docs/audit-evidence-r6-20261108/`。

R14 run r14-20261109T071532Z-c7816d: profile `r14`, API/H5/Admin=3450/5523/5524, 127.0.0.1 only; complete group checked and registered by prepare_run.py.

R14 run r14-20261109T071702Z-de4049: profile `r14`, API/H5/Admin=3450/5523/5524, 127.0.0.1 only; complete group checked and registered by prepare_run.py.

R14 run r14-20261109T073226Z-da236e: profile `r14`, API/H5/Admin=3450/5523/5524, 127.0.0.1 only; complete group checked and registered by prepare_run.py.

R14 run r14-20261109T091438Z-140368: profile `r14`, API/H5/Admin=3450/5523/5524, 127.0.0.1 only; complete group checked and registered by prepare_run.py.

R14 run r14-20261109T091608Z-8829f0: profile `r14`, API/H5/Admin=3450/5523/5524, 127.0.0.1 only; complete group checked and registered by prepare_run.py.

R14 run r14-20261109T105936Z-c3defa: profile `r14`, API/H5/Admin=3450/5523/5524, 127.0.0.1 only; complete group checked and registered by prepare_run.py.

R15 run r15-20261109T134532Z-80ccf6: profile `r15`, API/H5/Admin=3650/5723/5724, 127.0.0.1 only; complete group checked and registered by prepare_run.py.

R15 run r15-20261110T035105Z-20a60b: profile `r15g2`, API/H5/Admin=3660/5733/5734, 127.0.0.1 only; complete group checked and registered by prepare_run.py.

R15 run r15-20261110T050130Z-e47cca: profile `r15g2`, API/H5/Admin=3660/5733/5734, 127.0.0.1 only; complete group checked and registered by prepare_run.py.

R15 run r15-20261110T130257Z-9be28d: profile `r15g3`, API/H5/Admin=3670/5743/5744, 127.0.0.1 only; complete group checked and registered by prepare_run.py.

R15 run r15-20261110T135852Z-163407: profile `r15`, API/H5/Admin=3650/5723/5724, 127.0.0.1 only; complete group checked and registered by prepare_run.py.

R15 run r15-20261111T065538Z-6d6954: profile `r15`, API/H5/Admin=3650/5723/5724, 127.0.0.1 only; complete group checked and registered by prepare_run.py.

R15 run r15-20261111T100633Z-2ad035: profile `r15`, API/H5/Admin=3650/5723/5724, 127.0.0.1 only; complete group checked and registered by prepare_run.py.
