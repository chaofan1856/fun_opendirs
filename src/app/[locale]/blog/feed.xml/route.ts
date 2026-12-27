import { listPosts } from "@/lib/blog";
import { getDict, ts } from "@/lib/i18n";
import { LOCALE_META, SITE_NAME, abs, isLocale } from "@/lib/site";

export const revalidate = 900;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** RSS 2.0 feed per locale: feed readers and AI crawlers pick up new articles without re-crawling the site. */
export async function GET(_req: Request, { params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) return new Response("Not found", { status: 404 });
  const d = getDict(locale);
  const { posts } = await listPosts({ take: 50 });
  const items = posts
    .map((p) => {
      const url = abs(`/${locale}/blog/${p.slug}`);
      return `<item><title>${esc(ts(p.title, locale))}</title><link>${url}</link><guid isPermaLink="true">${url}</guid>${
        p.publishedAt ? `<pubDate>${p.publishedAt.toUTCString()}</pubDate>` : ""
      }<description>${esc(ts(p.excerpt, locale))}</description></item>`;
    })
    .join("\n");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>
<title>${esc(`${SITE_NAME} · ${d.blog}`)}</title><link>${abs(`/${locale}/blog`)}</link><description>${esc(d.blogSub)}</description>
<language>${LOCALE_META[locale].hreflang}</language><atom:link href="${abs(`/${locale}/blog/feed.xml`)}" rel="self" type="application/rss+xml"/>
${items}
</channel></rss>`;
  return new Response(xml, { headers: { "Content-Type": "application/rss+xml; charset=utf-8", "Cache-Control": "public, max-age=900" } });
}
