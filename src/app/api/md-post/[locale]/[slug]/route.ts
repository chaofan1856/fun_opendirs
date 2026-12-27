import { getPost, postLocales, postToMarkdown } from "@/lib/blog";
import { ts } from "@/lib/i18n";
import { abs, isLocale } from "@/lib/site";

/** Markdown copy of a post for LLM crawlers (`/{locale}/blog/{slug}.md`). The HTML page stays canonical. */
export async function GET(_req: Request, { params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return new Response("Not found", { status: 404 });
  const post = await getPost(slug);
  if (!post || post.status !== "PUBLISHED" || !post.publishedAt || post.publishedAt > new Date()) return new Response("Not found", { status: 404 });
  const l = postLocales(post).includes(locale) ? locale : "en";
  const body = [
    `# ${ts(post.title, l)}`,
    "",
    `> ${ts(post.excerpt, l)}`,
    "",
    `Published: ${post.publishedAt.toISOString().slice(0, 10)} · Updated: ${post.updatedAt.toISOString().slice(0, 10)} · ${post.author}`,
    `Source: ${abs(`/${locale}/blog/${slug}`)}`,
    "",
    postToMarkdown(ts(post.content, l), abs(`/${locale}`)),
  ].join("\n");
  return new Response(body, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
      Link: `<${abs(`/${locale}/blog/${slug}`)}>; rel="canonical"`,
      "X-Robots-Tag": "noindex",
    },
  });
}
