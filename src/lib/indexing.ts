// Push new/changed URLs to search engines so they are crawled within hours instead of weeks.
//  - IndexNow: one call reaches Bing, Yandex, Naver, Seznam and Yep (Bing also feeds ChatGPT search / Copilot).
//  - Baidu active push (普通收录 API): required for fast indexing in China.
//  - Google has no general push API; it relies on the sitemap (submit it once in Search Console).
// Keys are set in Admin → SEO 设置 (Setting "seo"); INDEXNOW_KEY / BAIDU_PUSH_TOKEN in .env are fallbacks.
// Reads the table directly (not via settings.ts) so the CLI scripts can use this module outside Next.js.
import { prisma } from "./db";
import { LOCALES, SITE_URL } from "./site";

export type PushConfig = { indexNowKey: string; baiduToken: string; baiduSite: string };

export async function getPushConfig(): Promise<PushConfig> {
  const row = await prisma.setting.findUnique({ where: { key: "seo" } }).catch(() => null);
  const s = (row?.value ?? {}) as Partial<PushConfig>;
  return {
    indexNowKey: s.indexNowKey || process.env.INDEXNOW_KEY || "",
    baiduToken: s.baiduToken || process.env.BAIDU_PUSH_TOKEN || "",
    baiduSite: s.baiduSite || SITE_URL,
  };
}

export const isLocalSite = () => /localhost|127\.0\.0\.1/.test(SITE_URL);

export async function pushUrls(urls: string[]) {
  const list = [...new Set(urls)].filter((u) => u.startsWith(SITE_URL));
  if (!list.length || isLocalSite()) return { skipped: true as const, reason: isLocalSite() ? "local site (NEXT_PUBLIC_SITE_URL is localhost)" : "no URLs on this site" };
  const cfg = await getPushConfig();
  const results = await Promise.allSettled([indexNow(list, cfg), baiduPush(list, cfg)]);
  return { skipped: false as const, results: results.map((r) => (r.status === "fulfilled" ? r.value : String(r.reason))) };
}

async function log(engine: string, urls: number, ok: boolean, response: string) {
  await prisma.indexingLog.create({ data: { engine, urls, ok, response: response.slice(0, 1000) } }).catch(() => {});
}

async function indexNow(urls: string[], cfg: PushConfig) {
  const key = cfg.indexNowKey;
  if (!key) return "indexnow: no key";
  const host = new URL(SITE_URL).host;
  const res = await fetch("https://api.indexnow.org/indexnow", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ host, key, keyLocation: `${SITE_URL}/indexnow-key.txt`, urlList: urls.slice(0, 10000) }),
    signal: AbortSignal.timeout(15000),
  });
  const text = `${res.status} ${await res.text().catch(() => "")}`;
  await log("indexnow", urls.length, res.ok, text);
  return "indexnow: " + text;
}

async function baiduPush(urls: string[], cfg: PushConfig) {
  const token = cfg.baiduToken;
  if (!token) return "baidu: no token";
  // Baidu only accepts the site's own URLs; Chinese pages are what matter there.
  const zhFirst = [...urls.filter((u) => u.includes("/zh")), ...urls.filter((u) => !u.includes("/zh"))].slice(0, 2000);
  const res = await fetch(`http://data.zz.baidu.com/urls?site=${encodeURIComponent(cfg.baiduSite)}&token=${encodeURIComponent(token)}`, {
    method: "POST",
    headers: { "Content-Type": "text/plain" },
    body: zhFirst.join("\n"),
    signal: AbortSignal.timeout(15000),
  });
  const text = `${res.status} ${await res.text().catch(() => "")}`;
  await log("baidu", zhFirst.length, res.ok, text);
  return "baidu: " + text;
}

export function toolUrls(slug: string, locales: readonly string[] = LOCALES) {
  return locales.map((l) => `${SITE_URL}/${l}/sites/${slug}`);
}
