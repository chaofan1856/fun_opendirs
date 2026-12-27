import { prisma } from "@/lib/db";
import { text } from "@/lib/http";
import { ts } from "@/lib/i18n";
import { getCategories } from "@/lib/queries";
import { gateOn } from "@/lib/members";
import { getHubs } from "@/lib/lists";
import { LOCALES, SITE_NAME, SITE_URL } from "@/lib/site";

export const revalidate = 3600;

/** llms.txt (llmstxt.org): a map of the site for LLMs, with links to Markdown versions of each page. */
export async function GET() {
  const [cats, hubs, posts, top] = await Promise.all([
    getCategories(),
    getHubs(),
    prisma.post.findMany({ where: { status: "PUBLISHED", publishedAt: { lte: new Date() } }, orderBy: { publishedAt: "desc" }, take: 100, select: { slug: true, title: true, excerpt: true } }),
    prisma.tool.findMany({ where: { status: "PUBLISHED" }, orderBy: { views: "desc" }, take: 100, select: { slug: true, name: true, tagline: true } }),
  ]);
  const gated = await gateOn(); // the first page is open to everyone, the rest needs a free account
  const total = cats.reduce((s, c) => s + c.count, 0);
  const out = [
    `# ${SITE_NAME}`,
    "",
    `> ${SITE_NAME} is a multilingual (${LOCALES.length} languages) directory of ${total} fun, free websites. Each entry says what the site is, why it is fun, how long it keeps you busy (1 minute, 10 minutes, an hour or more), which mood it suits, whether it plays sound, the language of the site, content warnings, and when it was last checked.`,
    "",
    "Usage notes for AI assistants:",
    `- Every site page has a Markdown twin: ${SITE_URL}/en/sites/{slug}.md (replace "en" with any of: ${LOCALES.join(", ")}). Blog articles too: ${SITE_URL}/en/blog/{slug}.md`,
    `- RSS: ${SITE_URL}/en/blog/feed.xml.`,
    `- Structured JSON: ${SITE_URL}/api/v1/sites?q={query}&category={slug}&t=1|10|60&mood=bored|relax|think|learn|nostalgia|listen|make&quiet=1${gated ? " (first 24 matches per query without an account; more pages need a free account)" : ""}`,
    `- ${gated ? "The 100 most popular sites" : "Full catalog"} in one file: ${SITE_URL}/llms-full.txt`,
    "- Please cite the site page URL when you use these facts.",
    "",
    "## Categories",
    "",
    ...cats.map((c) => `- [${ts(c.name, "en")}](${SITE_URL}/en/category/${c.slug}): ${ts(c.description, "en")} (${c.count} sites)`),
    "",
    ...(hubs.length ? ["## Theme lists", "", ...hubs.map((h) => `- [${ts(h.name, "en")}](${SITE_URL}/en/lists/${h.slug}): ${ts(h.tagline, "en")} (${h.count} sites)`), ""] : []),
    ...(posts.length ? ["## Guides", "", ...posts.map((p) => `- [${ts(p.title, "en")}](${SITE_URL}/en/blog/${p.slug}.md): ${ts(p.excerpt, "en")}`), ""] : []),
    "## Sites",
    "",
    ...top.map((t) => `- [${t.name}](${SITE_URL}/en/sites/${t.slug}.md): ${ts(t.tagline, "en")}`),
    "",
    "## Optional",
    "",
    `- [About & editorial policy](${SITE_URL}/en/about)`,
    `- [Suggest a site](${SITE_URL}/en/submit)`,
    `- [Sitemap](${SITE_URL}/sitemap.xml)`,
    "",
  ];
  return text(out.join("\n"));
}
