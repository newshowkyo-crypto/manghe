# 本地执行命令（PowerShell）

工作目录E:\逆向\1。先读工具再执行，不能裸跑旧种子/恢复/停止脚本。

```powershell
& D:/dev-tools/Python311/python.exe docs/catpaw-r15-package/prepare_run.py --source E:/逆向/1/docs/evidence/catpaw-r18-20261110T150000Z-7c31a9/runtime.db --preflight-only
& D:/dev-tools/Python311/python.exe docs/catpaw-r15-package/prepare_run.py --source E:/逆向/1/docs/evidence/catpaw-r18-20261110T150000Z-7c31a9/runtime.db
```

本机PowerShell脚本执行策略禁止.ps1，套件不修改执行策略、不使用Bypass。以上直接调用现有原生Python准备工具。

准备工具将新run写到唯一活跃R15 CURRENT_RUN，端口以工具当次完整分配为准，不沿用预检的空闲组假定。必须读实际bootstrap/state并核实际服务身份后才能测。准备不启动或停止服务。

原有run_regression.ps1只运行选择回归，不代表全任务执行器。执行前审其当前env/入口/profile和新run限制，使用本次实际DB和完整端口；必要构建到新运行目录。其通过不代67/93/10或全部原acceptance。

```powershell
& D:/dev-tools/Python311/python.exe docs/catpaw-r20-loop-package/validate_loop.py
# 以下仅在原条件与新增返修都真实完成并交齐文件后：
& D:/dev-tools/Python311/python.exe docs/catpaw-r15-package/validate_package.py
& D:/dev-tools/Python311/python.exe docs/catpaw-r15-package/validate_package.py --completion
& D:/dev-tools/Python311/python.exe docs/catpaw-r20-loop-package/validate_loop.py --completion
```

以上任何必要失败按真实非零保存，不能外层吞错误。validate_loop普通模式只给未闭环计数。--completion现在应该失败，因为没有执行完新一轮，不能改门槛让初始包变绿。
