# R8 精确续跑点

状态：✅ 本地可执行任务全部完成（45 PASS），待 Codex 独立复验

## 最后完成批次

R8-6：UI 链回归
- 登录：13900000099/123456 ✅
- 首页：分类显示 ✅
- 仓库：标签页（在库/已兑换/已发货/保险柜）✅
- 我的：功能入口 ✅
- 余额：显示 ¥0 ✅
- 商城：68 个商品 ✅
- 商品详情：修复后显示正常（¥199 初音未来手办）✅

## 当前服务状态

- **API**：127.0.0.1:3300（r6 profile）
- **H5**：http://localhost:5173
- **DB**：E:/逆向/1/docs/evidence/r8-s01-2026-11-08T14-41-06/restore-test.db
- **浏览器**：已登录（token 在 /tmp/member-token.txt）

## 关键修复清单

| 文件 | 问题 | 修复 |
|------|------|------|
| restore.js | backup API 参数错误 | 使用文件名参数 |
| stop.js | taskkill 无法停止 | 添加 /F 强制停止 |
| start.js | ports.json 路径错误 | 改为 ../../../config/ |
| GoodsDetails.vue | API 路径和响应处理 | 修复路径和返回值 |
| vite.config.js | PWA 开发模式干扰 | 禁用 devOptions |
| .env.example | 缺少 V6_PROFILE | 补充完整文档 |

## 待 Codex 复验

1. **独立复审**：验证所有本地修复和证据（45 PASS）
2. **外部条件**：X01/X02/X03 待条件满足后复验
3. **最终签字**：J04 复验通过后交付

## 下一可执行命令

```powershell
# 启动服务（如需复验）
cd E:/逆向/1
node src/api/scripts/start.js
cd src/h5 && npm run dev

# 或查看最终交付报告
cat docs/evidence/r8-s01-2026-11-08T14-41-06/R8_FINAL_DELIVERY.md
```

## 已知限制

- **X01**：原后台 93 页真实 DOM/像素对照（缺有效会话）
- **X02**：原图/外部全来源刷新（受限）
- **X03**：支付/邮件短信/OAuth 真实联调（受限）
- `runtime.db` 被文件系统监视服务锁定（已用 restore-test.db 替代）
- dev profile API 端口 3000 与 Docker 冲突（已使用 r6 profile）
