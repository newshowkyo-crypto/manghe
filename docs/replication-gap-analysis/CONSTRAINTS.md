# 复刻补全约束文件

## 1. 技术约束

### 后端

- Node.js 18+
- Express 5
- better-sqlite3
- 不得使用 ORM（直接 SQL）
- 不得引入新的重型依赖

### 前端

- Vue 3
- Vite
- Vant 4
- vue-i18n
- 不得引入 UI 框架（除 Vant）

### Admin

- Vue 3
- Vite
- Element Plus
- 不得引入 UI 框架（除 Element Plus）

## 2. 数据约束

- 金额：最小货币单位整数
- 币种：ISO 4217（CNY/JPY/BHD 等）
- 汇率：成交快照
- 幂等：request_id 唯一
- 审计：所有资金操作记录

## 3. 安全约束

- JWT 密钥：环境变量（不得硬编码）
- 回调签名：CALLBACK_SECRET 强校验
- CORS：仅允许特定来源
- SQL 注入：参数化查询
- XSS：输入过滤

## 4. 性能约束

- API P95 < 500ms
- LCP < 2.5s
- INP < 200ms
- CLS < 0.1
- 数据库查询 < 100ms

## 5. 兼容性约束

- 浏览器：Chrome 90+, Safari 14+, Firefox 88+
- 移动端：iOS 14+, Android 10+
- 屏幕尺寸：360px - 1920px

## 6. 法律约束

- 不得侵犯原站知识产权
- 不得使用原站真实数据
- 不得用于商业用途
- 仅用于学习和研究

## 7. 流程约束

- 每完成一个页面：自测 + 截图
- 每完成一个模块：集成测试
- 每完成一个阶段：Codex 复审
- 不得跳过测试
- 不得篡改旧失败
