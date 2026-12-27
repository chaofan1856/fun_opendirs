/** Normalize a URL to https origin + path without tracking params. */
export function normalizeUrl(input: string): string {
  let s = input.trim();
  if (!/^https?:\/\//i.test(s)) s = "https://" + s;
  const u = new URL(s);
  u.hash = "";
  for (const k of [...u.searchParams.keys()]) {
    if (/^(utm_|ref$|ref_|via$|source$|fbclid|gclid)/i.test(k)) u.searchParams.delete(k);
  }
  let out = u.toString();
  if (u.pathname === "/" && !u.search) out = out.replace(/\/$/, "");
  return out;
}

/**
 * De-duplication key: host without "www." plus the path when the product lives under a path
 * (github.com/features/copilot and github.com are different tools).
 */
export function domainKey(input: string): string {
  const u = new URL(normalizeUrl(input));
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  const path = u.pathname.replace(/\/+$/, "");
  return path && path !== "/" ? host + path.toLowerCase() : host;
}

export function hostOf(input: string): string {
  return new URL(normalizeUrl(input)).hostname.replace(/^www\./, "");
}

export function slugify(name: string): string {
  return (
    name
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "site"
  );
}

/** True when the name is written in a non-Latin script (创客贴, ГигаЧат), where slugify() keeps nothing useful. */
export function isNonLatinName(name: string): boolean {
  return /\p{L}/u.test(name.normalize("NFKD").replace(/[\p{Script=Latin}\p{M}]/gu, ""));
}

/**
 * Slug from the site's host, for non-Latin names: chuangkit.com -> chuangkit, xinghuo.xfyun.cn -> xinghuo-xfyun.
 * Drops www/app/web, the top-level domain and a com/net/org/co/gov/edu/ac second level; a name shorter than
 * 5 letters keeps its TLD (giga.chat -> giga-chat). Mirrored in the
 * 20261127000000_tool_redirects migration, which renamed the tools listed before this existed.
 */
export function slugFromUrl(url: string): string {
  const labels = hostOf(url).toLowerCase().split(".");
  const tld = labels.length > 1 ? labels.pop()! : "";
  if (labels.length > 1 && /^(com|net|org|co|gov|edu|ac)$/.test(labels[labels.length - 1])) labels.pop();
  if (labels.length > 1 && /^(www|app|web)$/.test(labels[0])) labels.shift();
  if (labels.length === 1 && labels[0].length < 5 && tld) labels.push(tld);
  return labels.join("-").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
}

/** Outbound link with attribution, so tool owners can see the traffic in their analytics. */
export function outboundUrl(url: string, siteName = "opendirs-fun"): string {
  try {
    const u = new URL(url);
    u.searchParams.set("ref", siteName.toLowerCase().replace(/\s+/g, ""));
    return u.toString();
  } catch {
    return url;
  }
}

/**
 * The link behind "Visit website" buttons: the affiliate link when the editor set one (used as-is, so its
 * tracking parameters stay intact), otherwise the official site with our ref parameter.
 * Affiliate links must carry rel="sponsored" (Google's link-attribute rules) and be disclosed to visitors.
 */
export function visitLink(tool: { url: string; affiliateUrl?: string | null }): { href: string; rel: string; affiliate: boolean } {
  if (tool.affiliateUrl) return { href: tool.affiliateUrl, rel: "sponsored noopener", affiliate: true };
  return { href: outboundUrl(tool.url), rel: "noopener", affiliate: false };
}

/** Every locale's URL path for a tool page, for cache revalidation after an admin edit. */
export function toolPaths(slug: string, locales: readonly string[]): string[] {
  return locales.map((l) => `/${l}/sites/${slug}`);
}
