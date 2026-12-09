# Manghe 主机部署

这组文件用于 `/opt/manghe` 单机部署。应用代码通过 GitHub 发布，运行时数据库、上传目录、环境变量和 TLS 私钥保存在主机外部路径。

## 发布目录

- 当前版本：`/opt/manghe/current`
- 数据库：`/opt/manghe/data/blindbox-mx.db`
- 上传：`/opt/manghe/uploads`
- 运行环境：`/opt/manghe/shared/.env`

## 启动顺序

1. 复制 `.env.example` 到 `/opt/manghe/shared/.env`，填写真实生产值。
2. 设置 `ADMIN_PASSWORD`，长度至少 12 位。
3. 使用生产环境初始化命令创建数据库。
4. 完成真实支付、出金、物流、短信、推送、汇率、域名、TLS、法务和 AML 条件。
5. 运行 readiness 检查并确认所有生产门禁通过。
6. 执行 `systemctl enable --now manghe-api`。
7. 安装证书后把 Nginx 替换为域名 HTTPS 配置。

服务没有真实凭证时必须保持停止。开发夹具和模拟通道不能用于公网运行。
