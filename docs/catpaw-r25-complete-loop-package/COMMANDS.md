# 已验证的本地准备与校验入口

在PowerShell中进入E:\逆向\1；只调用已有原生Python工具，不运行.ps1、不修改系统执行策略。先阅读准备与写工具源码、核来源provenance。

```powershell
& D:/dev-tools/Python311/python.exe docs/catpaw-r15-package/prepare_run.py --source E:/逆向/1/docs/evidence/r15-20261110T135852Z-163407/runtime.db --preflight-only
& D:/dev-tools/Python311/python.exe docs/catpaw-r15-package/prepare_run.py --source E:/逆向/1/docs/evidence/r15-20261110T135852Z-163407/runtime.db
```

只读预检已实测exit0且无DB/config写入，实际准备时重新找完整空闲组，不沿用预检端口假设。来源是交付旧版本库而非已改主库，需要在新副本经过受控正式迁移链再测。不能把手工运行单个SQL文件seed新表当完整部署迁移通过；先修迁移保护和正确目标，禁止写任何旧库或主库。准备工具不启动/停止服务。

```powershell
& D:/dev-tools/Python311/python.exe docs/catpaw-r25-complete-loop-package/validate_loop.py
# 仅所有适用条件真实满足且最终报告/清理齐全后：
& D:/dev-tools/Python311/python.exe docs/catpaw-r15-package/validate_package.py
& D:/dev-tools/Python311/python.exe docs/catpaw-r15-package/validate_package.py --completion
& D:/dev-tools/Python311/python.exe docs/catpaw-r25-complete-loop-package/validate_loop.py --completion
```

validate_loop不执行业务或写DB，普通模式允许未完且输出精确未核覆盖数量；--completion初始应非零。必要真实业务/浏览器/迁移/部署命令由对应实现及fixture决定，审工具后执行并保存实际命令，不复制历史固定ID/端口/账号或假测试命令。已有run_regression只是选择回归，不是全部任务执行器；保护下按实际新run运行也不能代全原范围。
