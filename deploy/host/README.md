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

## 短信、物流和出金

在后台「日常工作 → 真实凭证」查看三项当前模式。模拟短信会在登录页回显验证码，模拟物流生成测试单号并随查询推进，模拟出金只生成内部流水。仅在隔离环境使用模拟模式。

1. 业务服务需要已迁移的数据库、固定的服务器端 `CONFIG_ENCRYPTION_KEY`、HTTPS `PUBLIC_BASE_URL`、可用的供应商网络和回调入口。加密密钥与数据库分开备份。首次配置可在受限的非生产管理实例上完成，使用目标业务库和相同的加密密钥，配置期间禁止对外开放业务流量。生产服务仍需通过启动自检。
2. 预览服务 `manghe-preview` 仅能访问回环地址，使用独立演示库。请勿在预览库保存商户凭证。其他隔离预览实例可设置 `MANGHE_PREVIEW_ONLY=1` 禁止后台启用真实通道。
3. 管理员需有 `config_center.list` 和 `config_center.update` 权限。输入管理员密码，填写对应卡片，保存后检查格式。留空保留原值，已启用通道换密钥立即生效。地址变更时应一并重新填写凭证。
4. 检查格式仅验证本地配置。先用供应商测试账户完成授权联调，再确认「启用真实通道」。切换后新请求立即生效，重启仍保留。存在未完成的出金或运单时先对账或完成履约。生产环境禁止切回模拟。

| 通道 | 配置和核对项 |
| --- | --- |
| Twilio | 填写 Account SID、Auth Token 和可向墨西哥发送验证码的号码。核对[消息接口](https://www.twilio.com/docs/messaging/api/message-resource)受理结果和实际到达情况。 |
| 阿里云国际短信 | 填写 Access Key ID、Access Key Secret 和发送方标识。墨西哥使用 [SendMessageToGlobe](https://www.alibabacloud.com/help/en/sms/developer-reference/api-dysmsapi-2018-05-01-sendmessagetoglobe)。 |
| Skydropx | 官方地址留空，填 OAuth 客户端凭证、寄件信息、承运商、包装代码和实际货物分类代码。确认报价、建单、面单与轨迹。旧版 API Key 仅用于兼容网关。详见[墨西哥 API](https://pro.skydropx.com/es-MX/api-docs/)。 |
| Estafeta | 需要兼容项目 `POST /labels` 和 `GET /tracking` 的 HTTPS 网关和 API Key。使用签名物流回调时配置共享密钥和 `/api/callback/3pl`。 |
| 通用 SPEI | 填写服务根地址、API Key 和签名密钥。创建代付调用 `POST /payouts`，幂等键为出金单号。回调至 `/api/callback/payout/generic`，使用原始请求体 HMAC-SHA256 十六进制签名头 `x-signature`，终态回执须含 `payout_id`、`txn_id`、`status`、`amount_minor`、`currency`。须核对服务商受理、到账或失败回执及对账结果。 |

以上操作不替代正式业务的外部授权、沙箱验收和真实交易核验。
