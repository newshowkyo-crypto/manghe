# R11精确续跑点

状态独立FAIL，下一轮开发待执行。先读整个包。最高优先L03/B05的实际单位/汇率错误，不先改测试数字制造全绿。

下一只读命令：
```powershell
Set-Location E:/逆向/1
rg -n 'convertMinor|toCents|fromCents|currency|withdrawal' src/api/routes/order.js src/api/routes/member-ext.js src/api/lib/money.js
```

基于当前新副本，明确定义钱包/订单/流水/提现币种；配置CNY→JPY=20，129CNY应2580JPY，提现100JPY应100最小单位。实际原反例在currency-results.json。先修真实业务及全调用方，再改旧L03错误预期，保留原失败证据。

随后翻译1139长同文/语义审校，修任务证据错配与J01假UI断言，再继续原49范围至最后交付。保留正常CNY与重抽并发/签到、部署/CSS/仓库进展，不从头重造项目。

本轮自己的API已停，用户现有服务未动；原交付库只读。本轮审查库及旧证据不能复用写测试。每批更新当前ID/真实run/源码hash/PID端口/实际库身份/完成证据/最近失败/下一命令/清理。会话限制写未完成续跑，外部条件只最小范围保留。
