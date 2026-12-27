import { text } from "@/lib/http";
import { toolMarkdown } from "@/lib/markdown";
import { getSimilar, getToolBySlug } from "@/lib/queries";
import { abs, isLocale } from "@/lib/site";

export async function GET(_req: Request, { params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return new Response("Not found", { status: 404 });
  const tool = await getToolBySlug(slug);
  if (!tool || tool.status !== "PUBLISHED") return new Response("Not found", { status: tool?.status === "DEAD" ? 410 : 404 });
  const alts = await getSimilar(tool.id, tool.categoryId, 5);
  const res = text(toolMarkdown(tool, alts, locale), "text/markdown; charset=utf-8", 3600);
  // the HTML page is the canonical version of this content
  res.headers.set("Link", `<${abs(`/${locale}/sites/${slug}`)}>; rel="canonical"`);
  res.headers.set("X-Robots-Tag", "noindex");
  return res;
}
