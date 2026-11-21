# 已审本地入口

以下在 `E:/逆向/1` 执行。不要在命令中添加秘密、Cookie或旧账号。

```powershell
& D:/dev-tools/Python311/python.exe docs/catpaw-r14-package/validate_package.py
& D:/dev-tools/Python311/python.exe docs/catpaw-r14-package/prepare_run.py --preflight-only
& D:/dev-tools/Python311/python.exe docs/catpaw-r14-package/prepare_run.py
& docs/catpaw-r14-package/run_regression.ps1
```

`--preflight-only`不建DB、不改端口登记。正式prepare只读冻结源、新建一致性副本，完整组查占用后登记；不会停止任何服务。它不会启动API。固定组首候选为3450/5523/5524，冲突改另一个完整组并写bootstrap与config/ports.json，所有客户端从CURRENT_RUN/真实服务身份取值。

`run_regression.ps1 -CoreOnly`仅供工具/身份或核心修复定向回归；完整模式会双构建，运行现有商城/普通购抽/仓库/提现/福利模拟/角色及浏览器子集。脚本名仍叫r13只是复用已有已审实现，它已按新bootstrap.profile取端口，不能据此退回写旧run。完整模式也不是全部原49任务。

同一活跃run可保存多个唯一attempt；代码变更后只对受影响部分回归，最后做全量集成。会话交付后的CURRENT_RUN必须标FRESH_RUN_REQUIRED；下一轮重新prepare，不能写旧交付证据。新run需要继承本轮自己的新数据版本时，可用`--source`指向有bootstrap的一致性来源，但必须先保存来源/原因，不接受主库或无来源路径。

74入口负向验证需要传新run环境，且扩展清单必须复制到本run目录；当前旧清单只是起点。不要让旧脚本默认3000、主库或旧账号，也不要运行旧远程脚本。新增业务测试应使用自有harness/实际身份证明，在本run保存新文件。

```powershell
& D:/dev-tools/Python311/python.exe docs/catpaw-r14-package/validate_package.py --completion
```

最后一条在当前未完成状态下应非零退出，这是完成门槛生效，不是产品测试失败。未完成时继续子条件，不修改校验器绕过。
