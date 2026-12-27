import "server-only";
import { prisma } from "./db";
import { hasLocale } from "./i18n";
import { postLocales } from "./blog";
import { LOCALES, LOCALE_META, SITE_URL, type Locale } from "./site";

/** Tools per sitemap file. Each tool yields up to 13 <url> entries (one per locale); 3500 keeps a file under the 50,000-URL limit. */
export const TOOLS_PER_SITEMAP = 3500;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

type Entry = { path: string; lastmod?: Date; changefreq?: string; priority?: number; locales?: readonly Locale[] };

/** Every page is listed once per locale with xhtml:link hreflang alternates, as Google recommends. */
export function urlset(entries: Entry[]) {
  const body = entries
    .flatMap((e) =>
      (e.locales ?? LOCALES).map((l) => {
        const alts = (e.locales ?? LOCALES).map((a) => `<xhtml:link rel="alternate" hreflang="${LOCALE_META[a].hreflang}" href="${esc(`${SITE_URL}/${a}${e.path}`)}"/>`).join("");
        const xdef = `<xhtml:link rel="alternate" hreflang="x-default" href="${esc(`${SITE_URL}/en${e.path}`)}"/>`;
        return `<url><loc>${esc(`${SITE_URL}/${l}${e.path}`)}</loc>${e.lastmod ? `<lastmod>${e.lastmod.toISOString()}</lastmod>` : ""}${
          e.changefreq ? `<changefreq>${e.changefreq}</changefreq>` : ""
        }${e.priority != null ? `<priority>${e.priority.toFixed(1)}</priority>` : ""}${alts}${xdef}</url>`;
      }),
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${body}\n</urlset>`;
}

export async function sitemapNames() {
  const tools = await prisma.tool.count({ where: { status: "PUBLISHED" } });
  const parts = Math.max(1, Math.ceil(tools / TOOLS_PER_SITEMAP));
  return ["pages", ...Array.from({ length: parts }, (_, i) => `sites-${i + 1}`), "blog"];
}

export async function buildSitemap(name: string): Promise<string | null> {
  if (name === "pages") {
    const [cats, tags] = await Promise.all([
      prisma.category.findMany({ where: { tools: { some: { status: "PUBLISHED" } } }, select: { slug: true, updatedAt: true } }),
      // only tags with enough tools to be indexable (matches the noindex rule on tag pages)
      prisma.$queryRaw<{ slug: string }[]>`SELECT g.slug FROM "Tag" g JOIN "ToolOnTag" tt ON tt."tagId" = g.id JOIN "Tool" t ON t.id = tt."toolId" AND t.status = 'PUBLISHED' GROUP BY g.slug HAVING count(*) >= 3`,
    ]);
    const hubs = await prisma.hub.findMany({ where: { enabled: true }, select: { slug: true, updatedAt: true, name: true, description: true } });
    const latest = await prisma.tool.findFirst({ where: { status: "PUBLISHED" }, orderBy: { publishedAt: "desc" }, select: { publishedAt: true } });
    return urlset([
      { path: "", lastmod: latest?.publishedAt ?? undefined, changefreq: "daily", priority: 1 },
      { path: "/categories", changefreq: "weekly", priority: 0.8 },
      { path: "/browse", changefreq: "daily", priority: 0.8 },
      { path: "/roam", changefreq: "monthly", priority: 0.7 },
      { path: "/new", lastmod: latest?.publishedAt ?? undefined, changefreq: "daily", priority: 0.8 },
      { path: "/submit", priority: 0.3 },
      { path: "/submit/ad", priority: 0.3 },
      { path: "/advertise", priority: 0.3 },
      { path: "/about", priority: 0.3 },
      ...cats.map((c) => ({ path: `/category/${c.slug}`, lastmod: c.updatedAt, changefreq: "daily", priority: 0.9 })),
      ...tags.map((t) => ({ path: `/tag/${t.slug}`, changefreq: "weekly", priority: 0.6 })),
      { path: "/blog", changefreq: "daily", priority: 0.7 },
      { path: "/lists", changefreq: "weekly", priority: 0.7 },
      ...hubs.map((h) => ({ path: `/lists/${h.slug}`, lastmod: h.updatedAt, changefreq: "weekly", priority: 0.8, locales: LOCALES.filter((l) => l === "en" || (hasLocale(h.name, l) && hasLocale(h.description, l))) })),
    ]);
  }
  const m = name.match(/^sites-(\d+)$/);
  if (m) {
    const i = Number(m[1]) - 1;
    const rows = await prisma.tool.findMany({
      where: { status: "PUBLISHED" },
      orderBy: { id: "asc" },
      skip: i * TOOLS_PER_SITEMAP,
      take: TOOLS_PER_SITEMAP,
      select: { slug: true, updatedAt: true, lastVerifiedAt: true, description: true },
    });
    if (!rows.length && i > 0) return null;
    return urlset(rows.map((t) => ({ path: `/sites/${t.slug}`, lastmod: t.lastVerifiedAt && t.lastVerifiedAt > t.updatedAt ? t.lastVerifiedAt : t.updatedAt, priority: 0.7, locales: LOCALES.filter((l) => l === "en" || hasLocale(t.description, l)) })));
  }
  if (name === "blog") {
    const posts = await prisma.post.findMany({ where: { status: "PUBLISHED", publishedAt: { lte: new Date() } }, orderBy: { publishedAt: "desc" }, take: 5000, select: { slug: true, updatedAt: true, title: true, content: true } });
    return urlset(posts.map((p) => ({ path: `/blog/${p.slug}`, lastmod: p.updatedAt, priority: 0.7, locales: postLocales(p) })));
  }
  return null;
}
