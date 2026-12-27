import { text } from "@/lib/http";
import { sitemapNames } from "@/lib/sitemap";
import { SITE_URL } from "@/lib/site";

export const revalidate = 3600;

/** Sitemap index -> /sitemaps/pages.xml, /sitemaps/sites-N.xml, /sitemaps/blog.xml */
export async function GET() {
  const names = await sitemapNames();
  const now = new Date().toISOString();
  const body = names.map((n) => `<sitemap><loc>${SITE_URL}/sitemaps/${n}.xml</loc><lastmod>${now}</lastmod></sitemap>`).join("\n");
  return text(`<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</sitemapindex>`, "application/xml; charset=utf-8");
}
