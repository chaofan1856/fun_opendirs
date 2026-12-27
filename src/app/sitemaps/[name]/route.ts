import { text } from "@/lib/http";
import { buildSitemap } from "@/lib/sitemap";

export const revalidate = 3600;

export async function GET(_req: Request, { params }: { params: Promise<{ name: string }> }) {
  const name = (await params).name.replace(/\.xml$/, "");
  const xml = await buildSitemap(name);
  if (!xml) return new Response("Not found", { status: 404 });
  return text(xml, "application/xml; charset=utf-8");
}
