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

## 主机构建和预览

在候选发布目录运行以下命令。后台页面位于 /admin/，后台接口由 Nginx 转发至 /api/admin/。

```bash
npm run ci:install
npm run build:h5
VITE_ADMIN_BASE=/admin/ VITE_ADMIN_API_BASE_URL=/api/admin npm run build:admin
```

部署时将两个 Nginx 片段放入 /etc/nginx/snippets/，并启用 manghe-http.conf。切换前执行 nginx -t。

私有预览使用 manghe-preview.service。演示库和上传目录位于 /var/lib/manghe-preview，环境文件 /etc/manghe/preview.env 由 root 保管。预览 API 和 Nginx 仅监听服务器回环地址。使用 SSH 本地转发后，前台访问 http://127.0.0.1:18080/，后台访问 http://127.0.0.1:18080/admin/。

```bash
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:18080:127.0.0.1:18080 manghevps
```
