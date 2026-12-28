# opendirs fun

有趣网站导航，13 种语言。技术与 opendirs 相同：Next.js 16、Ant Design 6、Prisma 6、PostgreSQL。独立代码、独立数据库、独立容器。

## 本地运行

```bash
npm install
cp .env.example .env      # 填写 DATABASE_URL、ADMIN_TOKEN、CRON_SECRET
npm run db:start          # 本地数据库，端口 54399，保持运行
npm run db:deploy         # 建表
npm run db:seed           # 11 个分类、1145 个网站、3 份主题清单；重复执行不会覆盖后台的修改
npm run build && npx next start -p 3800
```

前台 http://localhost:3800/zh ，后台 http://localhost:3800/admin （口令是 `.env` 里的 `ADMIN_TOKEN`）。

## 主要页面

| 地址 | 内容 |
|---|---|
| `/{lang}` | 按时间和心情抽一个网站、编辑精选、分类、主题清单 |
| `/{lang}/roam` | 随便逛逛，可只看安静的 |
| `/{lang}/browse` | 全部网站，按时间、心情、声音、语言筛选 |
| `/{lang}/category/{slug}`、`/{lang}/lists/{slug}` | 分类、主题清单 |
| `/{lang}/sites/{slug}` | 网站介绍，加 `.md` 是 Markdown 版 |
| `/api/v1/sites`、`/api/random` | 公开数据接口、随机接口 |

## 数据

- 首批内容：`prisma/seed-sites.json`（网站）、`prisma/seed-taxonomy.json`（分类和清单）。
- 去重按完整网址，不按域名，因为 neal.fun 这类网站有多个条目。
- 时长、心情、声音、内容提醒是编辑判断，可在后台修改。
- 用户提交的网址由 AI 写介绍并翻译，AI 接口在后台「站点设置」填写；没有接口时进入待审核。
- 广告位有 4 个：全站横幅、网站列表、网站详情、主题清单，在后台「广告投放」维护（广告、开关、名称和报价）。随便逛逛页只有全站横幅。

## 防爬虫

代码在 `src/lib/shield.ts`、`crawler-verify.ts`、`challenge.ts`，设置和拦截记录在后台「站点设置 → 防爬虫」。

- 按访客限速，拒绝脚本直接抓网页，点了隐藏蜜罐链接的会被封禁。
- 自称 Google、Bing、百度等搜索引擎的，反查 IP 核实，冒充的拒绝。
- 每小时翻页较多时要通过一次浏览器验证（自动完成），每天能看的不同网站有上限。
- `/api/v1/sites` 未登录只返回每次查询的前 24 个；`/llms-full.txt` 只含最热门的 100 个网站。
- 限速和封禁记在内存里，部署后清零。

## 检查

```bash
npx tsc --noEmit
npm run test:migrations
npm run build
```

部署见 [docs/07-auto-deployment.md](docs/07-auto-deployment.md)。
