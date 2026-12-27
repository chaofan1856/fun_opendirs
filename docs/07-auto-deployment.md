# 部署到 VPS

和 opendirs 同一台服务器，但目录、数据库、容器、部署账号全部独立：

| 项 | 值 |
|---|---|
| 目录 | `/opt/fundirs`（代码在 `/opt/fundirs/app`，环境变量在 `/opt/fundirs/.env`） |
| 域名 | `fun.opendirs.com`，由 Nginx Proxy Manager 转到 `http://fundirs-app:3000` |
| 数据库 | Compose 项目 `fundirs` 自己的 Postgres |
| 部署脚本 | `/usr/local/sbin/fundirs-push-deploy` |
| 部署账号 | `fundirs-deploy`，只能触发本项目的部署 |

构建时和其他站点共用 `/run/lock/vps-build.lock`，同一时间只构建一个项目。

## 1. 首次部署（服务器上用 root 执行）

先给仓库加一把只读 Deploy Key，把代码克隆到 `/opt/fundirs/app`（分支 `main`）。然后创建环境变量，值不要发到聊天里：

```bash
set -e
cd /opt/fundirs
test ! -e .env
umask 077
printf 'POSTGRES_PASSWORD=%s\nADMIN_TOKEN=%s\nCRON_SECRET=%s\n' "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" > .env
```

构建并启动。`flock` 会等其他项目构建完：

```bash
set -e
dc() { docker compose --env-file /opt/fundirs/.env -f /opt/fundirs/app/compose.npm.yaml "$@"; }
flock -w 1800 /run/lock/vps-build.lock docker compose --env-file /opt/fundirs/.env -f /opt/fundirs/app/compose.npm.yaml build web
dc up -d --wait db
dc run --rm --no-deps web npm run db:deploy
dc run --rm --no-deps web npm run db:seed
install -o root -g root -m 755 /opt/fundirs/app/scripts/deploy-production.sh /usr/local/sbin/fundirs-push-deploy
/usr/local/sbin/fundirs-push-deploy
```

## 2. 域名

1. DNS 增加 `fun` 记录，指向同一台服务器。
2. Nginx Proxy Manager 新建 Proxy Host：`fun.opendirs.com` → `http://fundirs-app:3000`，申请 SSL 证书，**关闭 Cache Assets**（它会把故障期间的错误缓存下来）。

## 3. 推送后自动部署

1. 在自己的电脑生成一对专用 ed25519 密钥。
2. 服务器创建账号 `fundirs-deploy`，在它的 `authorized_keys` 写入：

   ```
   restrict,command="/usr/bin/sudo -n /usr/local/sbin/fundirs-push-deploy" ssh-ed25519 公钥
   ```

3. 用 `visudo -f /etc/sudoers.d/fundirs-deploy` 写入：

   ```
   fundirs-deploy ALL=(root) NOPASSWD: /usr/local/sbin/fundirs-push-deploy ""
   ```

4. GitHub 仓库 Settings → Secrets → Actions 增加 `VPS_HOST`、`VPS_PORT`、`VPS_HOST_KEY`、`VPS_DEPLOY_KEY`、`CRON_SECRET`（与服务器 `.env` 相同）。

5. 取消 `.github/workflows/` 里 `deploy-production.yml` 的 `push` 和 `scheduled-jobs.yml` 的 `schedule` 注释（现在只能手动触发）。

之后推送 `main` 就会部署。脚本先备份数据库，再迁移、构建、切换；新版本 4 分钟内没通过检查会退回上一版（数据库迁移不会退回）。改过 `scripts/deploy-production.sh` 后要重新执行一次上面的 `install`。

## 4. 修改数据库字段

```bash
npm run db:migrate -- --name add_something
```

把新生成的迁移目录和 `prisma/schema.prisma` 一起提交。新增字段用可空或默认值。生产环境不要运行 `migrate dev`、`migrate reset` 或 `db push`。
