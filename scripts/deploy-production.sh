#!/usr/bin/env bash
set -euo pipefail
export HOME=/root GIT_TERMINAL_PROMPT=0
cd /opt/fundirs
exec 9>/run/lock/fundirs-push-deploy.lock
flock -w 900 9

[[ "$(git -C app branch --show-current)" == main ]] || { echo '当前分支不是 main'; exit 1; }
[[ -z "$(git -C app status --porcelain)" ]] || { echo 'VPS 工作区不干净'; git -C app status --short; exit 1; }
git -C app fetch origin main
target=$(git -C app rev-parse FETCH_HEAD)
git -C app merge-base --is-ancestor HEAD "$target" || { echo 'VPS 与 main 已分叉，需手动处理'; exit 1; }

git -C app merge --ff-only "$target"
[[ "$(git -C app rev-parse HEAD)" == "$target" ]]

compose=(docker compose --env-file /opt/fundirs/.env -f /opt/fundirs/app/compose.npm.yaml)
"${compose[@]}" config --quiet
# Server-wide build queue: every site on this VPS (opendirs, FollowAtlas, TeleTop, GameHunt, ...) takes this lock
# while it builds, so two Next.js builds never run at once and starve the live sites of memory and CPU.
exec 8>/run/lock/vps-build.lock
echo "等待服务器上其他项目的构建完成（如有）…"
flock -w 1800 8 || { echo "30 分钟内没等到构建锁，放弃本次部署"; exit 1; }
# Remember the version that is serving right now, so a new one that does not answer can be undone.
check_app() {
  timeout 12 "${compose[@]}" exec -T web node -e '
    const { PrismaClient } = require("@prisma/client");
    const db = new PrismaClient();
    (async () => {
      const r = await fetch("http://127.0.0.1:3000/zh", { signal: AbortSignal.timeout(5000), redirect: "error" });
      if (r.status !== 200) throw new Error("Homepage unavailable");
      await db.tool.count();
      await db.$disconnect();
    })().catch(() => process.exit(1));
  ' >/dev/null 2>&1
}
wait_app() { # seconds
  local deadline=$((SECONDS + $1))
  while (( SECONDS < deadline )); do
    if check_app; then return 0; fi
    sleep 2
  done
  return 1
}
previous=fundirs-web:previous
rollback=0
if check_app; then
  running=$(docker inspect -f '{{.Image}}' "$("${compose[@]}" ps -q web)" 2>/dev/null || true)
  if [[ -n "$running" ]] && docker tag "$running" "$previous"; then rollback=1; fi
fi
"${compose[@]}" build web

# Back up before any migration; a failed backup/migration must not replace web.
umask 077
install -d -m 700 /opt/fundirs/backups
backup=$(mktemp /opt/fundirs/backups/pre-deploy-XXXXXXXX.dump)
"${compose[@]}" exec -T db pg_dump -U fundirs -d fundirs -Fc > "$backup"
test -s "$backup"
"${compose[@]}" exec -T db pg_restore --list < "$backup" >/dev/null
echo "数据库备份：$backup"
# keep only the 5 newest pre-deploy backups (one full dump per deploy otherwise piles up forever)
ls -1t /opt/fundirs/backups/pre-deploy-*.dump | tail -n +6 | xargs -r rm -f --

# Migrate, check for schema-only commits (missing migration SQL), and build the site in ONE one-off container
# on the compose network (the build reads the database) while the old app keeps serving. Only the finished
# .next is then layered onto the image (no container env or command is captured), so the switch below just
# restarts Next.js (seconds, not minutes), and a failed migration or build leaves the running site untouched.
image=fundirs-web:latest
builder="fundirs-build-$$"
out=$(mktemp -d /opt/fundirs/next-build-XXXXXXXX)
trap 'docker rm -f "$builder" >/dev/null 2>&1 || true; rm -rf -- "$out"' EXIT
# The VPS also runs other sites, and an unbounded build (all cores, several GB, swap already full) froze the
# whole host for minutes (502s on the live site). So the builder gets a low CPU weight (the live containers win
# whenever they need CPU, idle cores still speed the build), at most 3 cores, and a hard 4 GB memory cap without
# swap: if a build ever outgrows it, only the build fails and the running site is untouched.
"${compose[@]}" run -d --no-deps --name "$builder" web sh -c 'npm run db:deploy && npm run db:check && npm run build' >/dev/null
docker update --cpu-shares 128 --cpus 3 --memory 4g --memory-swap 4g "$builder" >/dev/null
docker logs -f "$builder" 2>&1 &
logs=$!
status=$(docker wait "$builder")
wait "$logs" || true
if [[ "$status" != 0 ]]; then
  oom=$(docker inspect -f '{{.State.OOMKilled}}' "$builder" 2>/dev/null || echo false)
  echo "构建失败（退出码 $status$([[ $oom == true ]] && echo '，超出 4 GB 内存上限')），线上版本未改动"
  exit 1
fi
docker cp "$builder:/app/.next" "$out/.next"
docker rm "$builder" >/dev/null
rm -rf -- "$out/.next/cache" # build-time compiler cache; the app recreates what it needs at runtime
test -f "$out/.next/BUILD_ID"
printf 'FROM %s\nCOPY --chown=node:node .next /app/.next\n' "$image" | docker build -q -t "$image" -f - "$out" >/dev/null
flock -u 8 # build done: the next project may build while this one switches over
"${compose[@]}" up -d --no-deps --force-recreate web

# Wait for the new app and DB (the build is already in the image, so this normally passes within seconds).
if wait_app 240; then
  echo "部署成功：$target（用时 ${SECONDS} 秒）"
  # old fundirs images left untagged by this deploy (only ours: they carry the Dockerfile's label)
  docker image prune -f --filter "label=org.fundirs.app=web" >/dev/null 2>&1 || true
  # build cache not used for a week (every npm ci change leaves 1 GB+ behind; recent cache keeps builds fast)
  docker builder prune -f --filter until=168h >/dev/null 2>&1 || true
  exit 0
fi

echo "部署失败：$target 未在 4 分钟内通过首页与数据库检查"
"${compose[@]}" ps || true
# what the hung or crashed container was doing: gone once it is replaced
web_id=$("${compose[@]}" ps -aq web || true)
if [[ -n "$web_id" ]]; then
  timeout 20 docker stats --no-stream "$web_id" || true
  docker logs --tail 60 "$web_id" 2>&1 || true
fi
if (( rollback )); then
  echo "正在退回上一个正常版本…"
  docker tag "$previous" "$image"
  "${compose[@]}" up -d --no-deps --force-recreate web
  if wait_app 180; then echo "已退回上一个正常版本，网站可以访问（数据库迁移不会回滚）"; else echo "退回后仍未通过检查，需要手动处理"; fi
else
  echo "部署前网站就没有正常响应，没有可退回的版本，需要手动处理"
fi
exit 1
