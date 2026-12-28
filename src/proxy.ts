import { NextResponse, type NextRequest } from "next/server";
import { isKnownLogo } from "@/lib/logo-allow";
import { clientIp } from "@/lib/http";
import { inspect, refusal } from "@/lib/shield";
import { HONEYPOT_PATH } from "@/lib/site";

// Keep in sync with LOCALES in src/lib/site.ts (the proxy runs before every request and stays light).
const LOCALES = ["en", "zh", "es", "hi", "ar", "fr", "bn", "pt", "ru", "id", "ja", "ko", "vi"];
// Files that really exist at the site root (src/app/*.txt|xml|svg routes and the favicon rewrite).
const ROOT_FILES = new Set(["robots.txt", "sitemap.xml", "llms.txt", "llms-full.txt", "indexnow-key.txt", "icon.svg", "favicon.ico"]);

/** Best match from Accept-Language by q-weight; "zh-TW" -> zh, "pt-BR" -> pt, "in" (old Indonesian) -> id. */
function negotiate(header: string): string {
  const prefs = header
    .split(",")
    .map((part) => {
      const [tag, q] = part.trim().split(";q=");
      return { lang: tag.toLowerCase().split("-")[0].replace(/^in$/, "id"), q: q ? Number(q) : 1 };
    })
    .filter((p) => p.lang && !Number.isNaN(p.q))
    .sort((a, b) => b.q - a.q);
  return prefs.find((p) => LOCALES.includes(p.lang))?.lang ?? "en";
}

/**
 * Every page lives under a locale prefix (crawlable, cacheable, hreflang-friendly). Requests without one
 * are redirected once based on Accept-Language. Crawlers always get /en (x-default) so indexing is stable.
 */
export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (pathname === "/_next/image") {
    const src = req.nextUrl.searchParams.get("url") || "";
    if (src.startsWith("/") || (await isKnownLogo(src))) return NextResponse.next();
    return new NextResponse("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  const first = pathname.split("/")[1];
  // the longest text export counts as a data API request
  if (pathname === "/llms-full.txt") {
    const v = await inspect(req, clientIp(req), "api");
    return v ? refusal(v, "api") : NextResponse.next();
  }
  if (ROOT_FILES.has(first) && pathname === `/${first}`) return NextResponse.next();
  // anti-scraping (src/lib/shield.ts): the public data APIs, the honeypot and every page request
  if (first === "api") {
    const area = pathname.startsWith(HONEYPOT_PATH) ? "honeypot" : "api";
    const v = await inspect(req, clientIp(req), area);
    return v ? refusal(v, area) : NextResponse.next();
  }
  if (!first.includes(".")) {
    const v = await inspect(req, clientIp(req), /^\/[a-z]{2}\/(?:sites|blog)\/[^/]+\.md$/.test(pathname) ? "markdown" : "page");
    if (v) return refusal(v, "page");
  }
  if (LOCALES.includes(first)) return NextResponse.next();
  // anything else that looks like a file (/wp-login.php, /.env, /foo.html) does not exist here: a plain 404,
  // instead of reaching the [locale] pages, which would fail on an unknown "locale"
  if (first.includes(".")) return new NextResponse("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });

  const ua = req.headers.get("user-agent") || "";
  const isBot = /bot|crawl|spider|slurp|bingpreview|facebookexternalhit|gpt|claude|perplexity/i.test(ua);
  const locale = isBot ? "en" : negotiate(req.headers.get("accept-language") || "");
  const url = req.nextUrl.clone();
  // "/de/sites/x" or "/zh-CN/sites/x": a language prefix we do not serve. Swap it instead of prefixing it,
  // which used to send visitors to "/en/de/sites/x" (a 404). "zh-CN" and "pt-BR" keep their base language.
  let rest = pathname;
  let lang = locale;
  if (/^[a-z]{2}(?:[-_][a-z0-9]{2,4})?$/i.test(first)) {
    rest = pathname.slice(first.length + 1) || "/";
    const base = first.slice(0, 2).toLowerCase();
    if (LOCALES.includes(base)) lang = base;
  }
  url.pathname = `/${lang}${rest === "/" ? "" : rest}`;
  url.search = search;
  // 308 (permanent, like 301 but keeps the method) so search engines consolidate "/" into "/en". The target
  // depends on the visitor's language, so shared caches must not reuse it for someone else.
  const res = NextResponse.redirect(url, 308);
  res.headers.set("Vary", "Accept-Language, User-Agent");
  res.headers.set("Cache-Control", "private, no-cache");
  return res;
}

export const config = {
  // Skip API, admin, OG image, flags, sitemaps and Next internals. Paths with a file extension do run here,
  // so unknown ones get a clean 404 (see ROOT_FILES).
  // /_next/image is checked too: only tool logos from the database are optimized (src/lib/logo-allow.ts).
  // The public data APIs and the honeypot are matched only for the anti-scraping limits.
  matcher: ["/((?!api|admin|og|sitemaps|_next).*)", "/_next/image", "/api/v1/:path*", "/api/md/:path*", "/api/md-post/:path*", "/api/hp/:path*"],
};
