import { prisma } from "./db";

/**
 * Anti-scraping shield, run by src/proxy.ts before pages and the public data APIs.
 *
 * The site wants search engines and AI crawlers (SEO/GEO) and offers /api/v1 to agents, so this does not block
 * bots as such. It limits how fast one IP can read, refuses scripted HTTP clients and headless browsers on HTML
 * pages, and bans IPs that keep hitting the limit or open the honeypot link (hidden in the footer, disallowed in
 * robots.txt, so only crawlers that ignore robots.txt ever follow it).
 *
 * State is in memory (one web container) and shared with the admin API through globalThis, because the proxy and
 * the route handlers are separate bundles in the same process. A restart or deploy clears counters and bans.
 */

export type ShieldSetting = {
  enabled?: boolean;
  /** Page views per IP for normal visitors. */
  pagesPerMin?: number;
  pagesPerHour?: number;
  /** /api/v1 and /api/md requests per IP (scripts are allowed there). */
  apiPerMin?: number;
  apiPerDay?: number;
  /** Refuse HTML pages to scripted clients (python-requests, curl, Scrapy, headless Chrome ...). */
  blockTools?: boolean;
  /** Ban length after repeated limit hits or the honeypot. */
  banMinutes?: number;
  /** IPs (or prefixes ending in "." / ":") never limited, e.g. the office or an uptime monitor. */
  allowIps?: string[];
};

export const SHIELD_DEFAULTS: Required<ShieldSetting> = {
  enabled: true,
  pagesPerMin: 60,
  pagesPerHour: 600,
  apiPerMin: 30,
  apiPerDay: 2000,
  blockTools: true,
  banMinutes: 60,
  allowIps: [],
};

export { HONEYPOT_PATH } from "./site";

type Kind = "browser" | "suspect" | "good" | "otherbot" | "tool";
type Win = { n: number; reset: number };
type Ban = { until: number; reason: string; at: number; ua: string };
type Event = { at: number; ip: string; reason: string; ua: string; path: string };
type State = {
  wins: Map<string, Win>;
  strikes: Map<string, Win>;
  bans: Map<string, Ban>;
  recent: Event[];
  counts: Record<string, number>;
  since: number;
  setting: Required<ShieldSetting>;
  settingAt: number;
  loading: Promise<void> | null;
};

const g = globalThis as typeof globalThis & { __odShield?: State };
const S: State = (g.__odShield ??= {
  wins: new Map(),
  strikes: new Map(),
  bans: new Map(),
  recent: [],
  counts: {},
  since: Date.now(),
  setting: SHIELD_DEFAULTS,
  settingAt: 0,
  loading: null,
});

// Search engines, AI assistants/crawlers, link previews, feed readers and uptime monitors.
const GOOD =
  /googlebot|google-inspectiontool|googleother|google-extended|storebot-google|adsbot-google|mediapartners-google|apis-google|feedfetcher-google|chrome-lighthouse|bingbot|adidxbot|bingpreview|msnbot|duckduckbot|duckassistbot|baiduspider|yandex|applebot|slurp|sogou|360spider|haosouspider|bytespider|petalbot|yeti|naverbot|seznambot|qwantbot|gptbot|oai-searchbot|chatgpt-user|claudebot|claude-user|claude-searchbot|anthropic-ai|perplexitybot|perplexity-user|ccbot|meta-externalagent|meta-externalfetcher|facebookexternalhit|facebot|twitterbot|linkedinbot|slackbot|discordbot|telegrambot|whatsapp|pinterestbot|redditbot|embedly|skypeuripreview|iframely|uptimerobot|betteruptime|pingdom|statuscake|site24x7|feedly|feedbin|inoreader|newsblur|amazonbot|ia_archiver|archive\.org_bot|mojeekbot/i;
// Scripted HTTP clients, headless browsers and scanners: fine for the JSON API, not for the HTML pages.
const TOOL =
  /python-requests|python-urllib|python-httpx|aiohttp|httpx|scrapy|curl\/|wget|go-http-client|java\/|okhttp|apache-httpclient|libwww-perl|lwp::|node-fetch|axios|undici|\bgot\b|headlesschrome|phantomjs|puppeteer|playwright|selenium|webdriver|colly|guzzlehttp|mechanize|http\.rb|rest-client|postmanruntime|insomnia|zgrab|masscan|nmap|nikto|sqlmap|nuclei|httrack|webcopier|offline explorer|teleport/i;
const OTHER_BOT = /bot|crawl|spider|scrape|fetch|archiver|index/i;

function kind(ua: string, acceptLanguage: string): Kind {
  if (!ua.trim()) return "tool";
  if (GOOD.test(ua)) return "good";
  if (TOOL.test(ua)) return "tool";
  if (OTHER_BOT.test(ua)) return "otherbot";
  // every real browser sends Accept-Language, also on client-side navigations and prefetches
  return acceptLanguage ? "browser" : "suspect";
}

function isPrivate(ip: string) {
  return ip === "local" || ip === "::1" || /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|fc|fd|::ffff:127\.)/i.test(ip);
}

function allowed(ip: string, list: string[]) {
  return list.some((a) => (/[.:]$/.test(a) ? ip.startsWith(a) : ip === a));
}

function loadSetting() {
  const age = Date.now() - S.settingAt;
  if (age < 60_000 || S.loading) return;
  S.loading = prisma.setting
    .findUnique({ where: { key: "shield" } })
    .then((row) => {
      S.setting = { ...SHIELD_DEFAULTS, ...((row?.value as ShieldSetting) ?? {}) };
    })
    .catch(() => {})
    .finally(() => {
      S.settingAt = Date.now();
      S.loading = null;
    });
}

/** Called after the admin saves the setting, so the next request reloads it. */
export function reloadShieldSetting() {
  S.settingAt = 0;
}

function sweep(map: Map<string, { reset?: number; until?: number }>, now: number) {
  if (map.size < 20000) return;
  for (const [k, v] of map) if ((v.reset ?? v.until ?? 0) < now) map.delete(k);
}

/** Adds `weight` to a fixed window and says whether it is still within `max`. */
function hit(key: string, weight: number, max: number, windowMs: number, now: number) {
  let w = S.wins.get(key);
  if (!w || w.reset < now) {
    sweep(S.wins, now);
    w = { n: 0, reset: now + windowMs };
    S.wins.set(key, w);
  }
  w.n += weight;
  return w.n <= max ? 0 : Math.ceil((w.reset - now) / 1000);
}

function record(ip: string, reason: string, ua: string, path: string, now: number) {
  S.counts[reason] = (S.counts[reason] ?? 0) + 1;
  S.recent.unshift({ at: now, ip, reason, ua: ua.slice(0, 160), path: path.slice(0, 160) });
  if (S.recent.length > 200) S.recent.length = 200;
}

function ban(ip: string, reason: string, ua: string, minutes: number, now: number) {
  sweep(S.bans, now);
  S.bans.set(ip, { until: now + minutes * 60_000, reason, at: now, ua: ua.slice(0, 160) });
}

export type Verdict = { status: 403 | 429; reason: string; retryAfter?: number } | null;

/**
 * Decides whether a request may go on. `area` is "page" for HTML/RSC page requests and "api" for the public data
 * APIs; "markdown" is the .md twin of a page, made for agents: page limits, but scripted clients are welcome.
 * Returns null to let it through.
 */
export function inspect(req: Request, ip: string, area: "page" | "markdown" | "api" | "honeypot"): Verdict {
  loadSetting();
  const s = S.setting;
  if (!s.enabled || isPrivate(ip) || allowed(ip, s.allowIps)) return null;
  const h = req.headers;
  // the editor's own browser (admin cookie) is never limited
  const admin = process.env.ADMIN_TOKEN;
  if (admin && h.get("cookie")?.includes(`wm_admin=${encodeURIComponent(admin)}`)) return null;

  const now = Date.now();
  const ua = h.get("user-agent") || "";
  const path = new URL(req.url).pathname;

  if (area === "honeypot") {
    ban(ip, "honeypot", ua, s.banMinutes * 6, now);
    record(ip, "honeypot", ua, path, now);
    return { status: 403, reason: "honeypot" };
  }

  const b = S.bans.get(ip);
  if (b && b.until > now) return { status: 403, reason: "banned", retryAfter: Math.ceil((b.until - now) / 1000) };
  if (b) S.bans.delete(ip);

  const k = kind(ua, h.get("accept-language") || "");
  if (area === "page" && k === "tool" && s.blockTools) {
    record(ip, "tool", ua, path, now);
    return { status: 403, reason: "tool" };
  }

  let wait = 0;
  if (area === "api") {
    const perMin = k === "good" ? s.apiPerMin * 4 : s.apiPerMin;
    wait = hit(`a:m:${ip}`, 1, perMin, 60_000, now) || hit(`a:d:${ip}`, 1, s.apiPerDay, 86_400_000, now);
  } else {
    // Background data requests (link prefetches and client-side navigations, sent with fetch()): a page with many
    // links in view prefetches each of them, so they get their own, larger budget. Next strips its RSC/prefetch
    // headers before the proxy runs, but browsers mark fetch() requests with Sec-Fetch-Dest: empty.
    const background = (h.get("sec-fetch-dest") || "document") === "empty";
    if (background)
      wait = hit(`p:bg:${ip}`, 1, s.pagesPerMin * 10, 60_000, now) || hit(`p:bh:${ip}`, 1, s.pagesPerHour * 10, 3_600_000, now);
    else if (k === "good") wait = hit(`p:g:${ip}`, 1, s.pagesPerMin * 5, 60_000, now);
    else {
      // unknown bots and browser-looking clients without Accept-Language get a third of a visitor's budget
      const div = k === "browser" ? 1 : 3;
      wait =
        hit(`p:m:${ip}`, 1, Math.max(5, Math.floor(s.pagesPerMin / div)), 60_000, now) ||
        hit(`p:h:${ip}`, 1, Math.max(20, Math.floor(s.pagesPerHour / div)), 3_600_000, now);
    }
  }
  if (!wait) return null;

  record(ip, area === "api" ? "api-limit" : "page-limit", ua, path, now);
  // keep hammering after being told to slow down: ban (crawlers we want back off on 429 and never get here)
  let st = S.strikes.get(ip);
  if (!st || st.reset < now) {
    sweep(S.strikes, now);
    st = { n: 0, reset: now + 3_600_000 };
    S.strikes.set(ip, st);
  }
  if (++st.n >= 30 && k !== "good") {
    ban(ip, "repeat", ua, s.banMinutes, now);
    S.strikes.delete(ip);
    record(ip, "ban", ua, path, now);
  }
  return { status: 429, reason: "limit", retryAfter: wait };
}

/** Admin → 站点设置 → 防爬虫: what the shield is doing right now. */
export function shieldSnapshot() {
  const now = Date.now();
  return {
    since: S.since,
    setting: S.setting,
    counts: S.counts,
    bans: [...S.bans.entries()]
      .filter(([, b]) => b.until > now)
      .map(([ip, b]) => ({ ip, ...b }))
      .sort((a, b) => b.at - a.at)
      .slice(0, 200),
    recent: S.recent.slice(0, 100),
  };
}

export function unban(ip?: string) {
  if (ip) {
    S.bans.delete(ip);
    S.strikes.delete(ip);
  } else {
    S.bans.clear();
    S.strikes.clear();
  }
}

/** Plain refusal pages: short, no-store, and noindex so a search engine never keeps one. */
export function refusal(v: NonNullable<Verdict>, area: "page" | "api" | "honeypot") {
  const headers = new Headers({ "Cache-Control": "no-store", "X-Robots-Tag": "noindex" });
  if (v.retryAfter) headers.set("Retry-After", String(v.retryAfter));
  if (area === "api") {
    headers.set("Content-Type", "application/json; charset=utf-8");
    const error = v.status === 429 ? "Too many requests, slow down" : "Forbidden";
    return new Response(JSON.stringify({ error, retryAfter: v.retryAfter ?? null }), { status: v.status, headers });
  }
  headers.set("Content-Type", "text/html; charset=utf-8");
  const msg =
    v.status === 429
      ? "访问太频繁，请稍后再试。<br>Too many requests. Please slow down and try again shortly."
      : v.reason === "tool"
        ? "请使用浏览器访问。数据接口见 <a href=\"/api/v1/sites\">/api/v1/sites</a>。<br>Please use a browser. For data, use the API at <a href=\"/api/v1/sites\">/api/v1/sites</a>."
        : "访问已被暂时限制。<br>Access is temporarily restricted.";
  const html = `<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>opendirs fun</title><body style="font:16px/1.7 system-ui,sans-serif;max-width:560px;margin:15vh auto;padding:0 20px;color:#333"><h1 style="font-size:20px">opendirs</h1><p>${msg}</p></body>`;
  return new Response(html, { status: v.status, headers });
}
