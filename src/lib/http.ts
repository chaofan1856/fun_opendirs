import { BlockList, isIP } from "node:net";
import { NextResponse } from "next/server";

export function json(data: unknown, init?: ResponseInit & { cache?: number }) {
  const headers = new Headers(init?.headers);
  if (init?.cache) headers.set("Cache-Control", `public, s-maxage=${init.cache}, stale-while-revalidate=${init.cache * 10}`);
  return NextResponse.json(data, { ...init, headers });
}

export function bad(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

export function text(body: string, contentType = "text/plain; charset=utf-8", cache = 3600) {
  return new NextResponse(body, {
    headers: { "Content-Type": contentType, "Cache-Control": `public, s-maxage=${cache}, stale-while-revalidate=${cache * 10}` },
  });
}

/** Very small in-memory rate limiter (per instance). Use Redis/Upstash for multi-instance deployments. */
const hits = new Map<string, { n: number; reset: number }>();
export function rateLimit(key: string, max: number, windowMs: number) {
  const now = Date.now();
  const h = hits.get(key);
  if (!h || h.reset < now) {
    hits.set(key, { n: 1, reset: now + windowMs });
    if (hits.size > 50000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    return true;
  }
  h.n++;
  return h.n <= max;
}

/**
 * The visitor IP as seen by the reverse proxy in front of the app (Nginx Proxy Manager sets X-Real-IP to the
 * connecting address and appends it to X-Forwarded-For). The first X-Forwarded-For entry is whatever the client
 * sent, so trusting it would let anyone dodge every rate limit by inventing a new IP per request.
 * Behind Cloudflare the connecting address is a Cloudflare server shared by many visitors; only then is the
 * visitor's address read from CF-Connecting-IP (a direct visitor could send any value in that header).
 */
export function clientIp(req: Request) {
  const ip = connectingIp(req);
  const visitor = req.headers.get("cf-connecting-ip")?.trim();
  return visitor && isIP(visitor) && isCloudflare(ip) ? visitor : ip;
}

function connectingIp(req: Request) {
  const real = req.headers.get("x-real-ip")?.trim();
  if (real) return real;
  const fwd = req.headers.get("x-forwarded-for")?.split(",").map((x) => x.trim()).filter(Boolean);
  return fwd?.length ? fwd[fwd.length - 1] : "local";
}

// https://www.cloudflare.com/ips/ (checked 2026-12-24; the list rarely changes)
const CLOUDFLARE = new BlockList();
for (const net of "173.245.48.0/20 103.21.244.0/22 103.22.200.0/22 103.31.4.0/22 141.101.64.0/18 108.162.192.0/18 190.93.240.0/20 188.114.96.0/20 197.234.240.0/22 198.41.128.0/17 162.158.0.0/15 104.16.0.0/13 104.24.0.0/14 172.64.0.0/13 131.0.72.0/22 2400:cb00::/32 2606:4700::/32 2803:f800::/32 2405:b500::/32 2405:8100::/32 2a06:98c0::/29 2c0f:f248::/32".split(" ")) {
  const [addr, bits] = net.split("/");
  CLOUDFLARE.addSubnet(addr, Number(bits), addr.includes(":") ? "ipv6" : "ipv4");
}

function isCloudflare(ip: string) {
  const v = isIP(ip);
  return v !== 0 && CLOUDFLARE.check(ip, v === 6 ? "ipv6" : "ipv4");
}

export function isBot(req: Request) {
  return /bot|crawl|spider|slurp|preview|headless|lighthouse/i.test(req.headers.get("user-agent") || "");
}

export function checkSecret(req: Request, envName: "CRON_SECRET" | "ADMIN_TOKEN") {
  const want = process.env[envName];
  if (!want) return false;
  const url = new URL(req.url);
  const got =
    req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ||
    url.searchParams.get("secret") ||
    (envName === "ADMIN_TOKEN" ? req.headers.get("cookie")?.match(/(?:^|;\s*)wm_admin=([^;]+)/)?.[1] : undefined);
  return got === want;
}
