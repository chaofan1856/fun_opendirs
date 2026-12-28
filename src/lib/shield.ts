import { isIP } from "node:net";
import { challengePage, hasPass } from "./challenge";
import { verifyCrawler } from "./crawler-verify";
import { prisma } from "./db";

/**
 * Anti-scraping shield, run by src/proxy.ts before pages and the public data APIs.
 *
 * The site wants search engines and AI crawlers (SEO/GEO) and offers /api/v1 to agents, so this does not block
 * bots as such. It limits how fast one IP can read, refuses scripted HTTP clients and headless browsers on HTML
 * pages, and bans IPs that keep hitting the limit or open the honeypot link (hidden in the footer, disallowed in
 * robots.txt, so only crawlers that ignore robots.txt ever follow it). On top of that:
 * - a User-Agent that says Googlebot, Bingbot, Baiduspider ... is checked by reverse DNS (crawler-verify.ts);
 * - after a number of pages an unknown browser has to pass a JavaScript check (challenge.ts);
 * - one visitor can open only so many different sites a day, which is what copying the catalog needs;
 * - an IPv6 visitor is counted by /64 (one connection owns all of it), and a whole IPv4 /24 shares a larger budget.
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
  /** Check search engine crawlers by reverse DNS and refuse impostors. */
  verifyBots?: boolean;
  /** Ask unknown browsers for the JavaScript check after `challengeAfter` pages in an hour. */
  challenge?: boolean;
  challengeAfter?: number;
  /** Different site pages one visitor may open per day. */
  sitesPerDay?: number;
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
  verifyBots: true,
  challenge: true,
  challengeAfter: 30,
  sitesPerDay: 300,
  allowIps: [],
};

export { HONEYPOT_PATH } from "./site";

type Kind = "browser" | "suspect" | "good" | "otherbot" | "tool";
type Win = { n: number; reset: number };
type Seen = { slugs: Set<string>; reset: number };
type Ban = { until: number; reason: string; at: number; ua: string };
type Event = { at: number; ip: string; reason: string; ua: string; path: string };
type State = {
  wins: Map<string, Win>;
  strikes: Map<string, Win>;
  seen: Map<string, Seen>;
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
  seen: new Map(),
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

/** The unit limits and bans apply to: the address, or for IPv6 its /64, since one connection can use any address in it. */
export function visitorKey(ip: string) {
  if (isIP(ip) !== 6) return ip;
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return mapped[1];
  const [head, tail] = ip.toLowerCase().split("::");
  const a = head ? head.split(":") : [];
  const b = tail ? tail.split(":") : [];
  const all = ip.includes("::") ? [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b] : a;
  return `${all.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

/** Chrome 89+, Edge and Firefox 90+ send Sec-Fetch-* with every request over HTTPS; copied User-Agents often do not. */
function claimsModernBrowser(ua: string) {
  const v = ua.match(/(?:Chrome|Firefox)\/(\d+)/);
  return Boolean(v && Number(v[1]) >= 90);
}

function kind(ua: string, acceptLanguage: string, secFetch: boolean): Kind {
  if (!ua.trim()) return "tool";
  if (GOOD.test(ua)) return "good";
  if (TOOL.test(ua)) return "tool";
  if (OTHER_BOT.test(ua)) return "otherbot";
  // every real browser sends Accept-Language, also on client-side navigations and prefetches
  return acceptLanguage && (secFetch || !claimsModernBrowser(ua)) ? "browser" : "suspect";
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

/** Counts different sites opened today. Returns seconds to wait once `max` is used up; sites already opened stay open. */
function newSite(key: string, slug: string, max: number, now: number) {
  let e = S.seen.get(key);
  if (!e || e.reset < now) {
    sweep(S.seen, now);
    e = { slugs: new Set(), reset: now + 86_400_000 };
    S.seen.set(key, e);
  }
  if (e.slugs.has(slug)) return 0;
  if (e.slugs.size >= max) return Math.ceil((e.reset - now) / 1000);
  e.slugs.add(slug);
  return 0;
}

/** For /api/v1 and /api/random: how many sites one visitor may receive per day (twice the page limit). False = used up. */
export function takeSites(ip: string, count: number) {
  const s = S.setting;
  if (!s.enabled || isPrivate(ip) || allowed(ip, s.allowIps)) return true;
  return !hit(`r:${visitorKey(ip)}`, count, s.sitesPerDay * 2, 86_400_000, Date.now());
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

export type Verdict = { status: 403 | 429; reason: string; retryAfter?: number; html?: string } | null;

/**
 * Decides whether a request may go on. `area` is "page" for HTML/RSC page requests and "api" for the public data
 * APIs; "markdown" is the .md twin of a page, made for agents: page limits, but scripted clients are welcome.
 * Returns null to let it through.
 */
export async function inspect(req: Request, address: string, area: "page" | "markdown" | "api" | "honeypot"): Promise<Verdict> {
  loadSetting();
  const s = S.setting;
  if (!s.enabled || isPrivate(address) || allowed(address, s.allowIps)) return null;
  const ip = visitorKey(address);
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

  const k = kind(ua, h.get("accept-language") || "", h.has("sec-fetch-site") || h.has("sec-fetch-mode"));
  // "claimed" and "unknown" crawlers (no DNS check exists, or DNS is down) are welcome too, with an hourly limit
  const check = k === "good" && s.verifyBots ? await verifyCrawler(ua, address) : "unknown";
  if (check === "fake") {
    record(ip, "fake-bot", ua, path, now);
    return { status: 403, reason: "fake-bot" };
  }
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
    if (k === "good")
      wait = hit(`p:g:${ip}`, 1, s.pagesPerMin * 5, 60_000, now) || (check === "real" ? 0 : hit(`p:gh:${ip}`, 1, s.pagesPerHour * 2, 3_600_000, now));
    else if (background && k === "browser")
      wait = hit(`p:bg:${ip}`, 1, s.pagesPerMin * 10, 60_000, now) || hit(`p:bh:${ip}`, 1, s.pagesPerHour * 10, 3_600_000, now);
    else {
      // unknown bots and browser-looking clients without Accept-Language get a third of a visitor's budget
      const div = k === "browser" ? 1 : 3;
      wait =
        hit(`p:m:${ip}`, 1, Math.max(5, Math.floor(s.pagesPerMin / div)), 60_000, now) ||
        hit(`p:h:${ip}`, 1, Math.max(20, Math.floor(s.pagesPerHour / div)), 3_600_000, now);
    }
    // IPv4 neighbours together get ten visitors' worth, so renting a block of addresses does not help much
    if (!wait && k !== "good" && isIP(ip) === 4) {
      const net = ip.slice(0, ip.lastIndexOf("."));
      wait = hit(`p:n:${background ? "b" : "d"}:${net}`, 1, s.pagesPerHour * (background ? 50 : 10), 3_600_000, now);
    }
    if (!wait && s.challenge && area === "page" && (k === "browser" || k === "suspect")) {
      const free = Math.max(3, Math.floor(s.challengeAfter / (k === "browser" ? 1 : 5)));
      const over = background ? hit(`c:b:${ip}`, 1, free * 10, 3_600_000, now) : hit(`c:d:${ip}`, 1, free, 3_600_000, now);
      if (over && !hasPass(h.get("cookie"), ip)) {
        record(ip, "challenge", ua, path, now);
        // a refused background request makes Next.js load the page itself, which then shows the check
        return { status: 403, reason: "challenge", html: background ? undefined : challengePage(ip) };
      }
    }
    // prefetching fetches sites the visitor may never open, so those are counted apart with more room
    const slug = path.match(/^\/[a-z]{2}\/sites\/([^/]+?)(?:\.md)?$/)?.[1];
    if (!wait && slug && k !== "good") {
      const max = k === "browser" ? s.sitesPerDay : Math.ceil(s.sitesPerDay / 3);
      wait = newSite(`${background ? "b" : "d"}:${ip}`, slug, background ? max * 3 : max, now);
      if (wait) {
        record(ip, "sites-limit", ua, path, now);
        return { status: 429, reason: "sites-limit", retryAfter: wait };
      }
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
    S.seen.delete(`d:${ip}`);
    S.seen.delete(`b:${ip}`);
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
  if (v.html) return new Response(v.html, { status: v.status, headers });
  const msg =
    v.reason === "sites-limit"
      ? "今天看的网站够多啦，明天再来吧。<br>You have opened a lot of sites today. Please come back tomorrow."
      : v.status === 429
      ? "访问太频繁，请稍后再试。<br>Too many requests. Please slow down and try again shortly."
      : v.reason === "tool"
        ? "请使用浏览器访问。数据接口见 <a href=\"/api/v1/sites\">/api/v1/sites</a>。<br>Please use a browser. For data, use the API at <a href=\"/api/v1/sites\">/api/v1/sites</a>."
        : "访问已被暂时限制。<br>Access is temporarily restricted.";
  const html = `<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>opendirs fun</title><body style="font:16px/1.7 system-ui,sans-serif;max-width:560px;margin:15vh auto;padding:0 20px;color:#333"><h1 style="font-size:20px">opendirs</h1><p>${msg}</p></body>`;
  return new Response(html, { status: v.status, headers });
}
