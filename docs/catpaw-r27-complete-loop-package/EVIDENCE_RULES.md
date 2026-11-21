# 有效证据与禁止自证

每条原条件/新子条件/行场景的SATISFIED必须是全部适用要求已完成，而非其中一次API成功。记录真实命令/cwd/非秘密环境/退出码/run/实际PID/DB/profile/对象ID/源码与构建hash、预期值与实测值、原始HTTP/DB/浏览器/性能/迁移材料。evidence_current为存在且非空的路径数组，优先指本轮新run，旧证据复用必须另附本轮源码一致与条件适用性复核，不能复制旧PASS结论。

禁止name=completion、R20 local verification，expected=PASS actual=PASS，expected=closed actual=closed；禁止command_current=see FINAL_DELIVERY_REPORT.md、“见报告”、Verified as part of等替代实际命令；不能把汇总自证当原始业务断言。正确例子：同号重试后wallet_delta_minor预期100/实际100；failed_items预期1/实际1且failed_member_delta预期0/实际0；精确页面路由/实体奖品ID、DB状态0→2、401/403拒绝后的状态未变。

业务正常必须HTTP与业务码/实体数据成功；负例单独预期。登录页/任意HTML200/非空快照/数组或文件存在/非空locale键/静态token/脚本数不能代功能。预期错误后要查DB/资产/状态/审计零副作用，不只看500。恢复要核新目标实际DB身份，性能必须真实观察条目，样本不足不是0、N/A或PASS。

ROW_COVERAGE每行正常业务与browser_navigation不得NA；其他不适用场景可NOT_APPLICABLE_WITH_EVIDENCE，但必须有具体来源/当前实际只读行为与证据，不能整行不适用。后台四角色各有真实资源/动作与数据范围允许拒绝结果；原内页像素缺会话写reference_limit，不阻塞本地动作。无原图不得造一致率。

校验器能拒绝显然的空字段/自证文字/缺行/降分母，却无法判断所有业务语义或真实性；实现代理有责任保存可复查原始证据，Codex最后独立判断。校验器通过只能写结构门槛通过。
