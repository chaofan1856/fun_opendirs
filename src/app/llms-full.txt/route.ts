import { prisma } from "@/lib/db";
import { text } from "@/lib/http";
import { fmtDate, ts } from "@/lib/i18n";
import { gateOn } from "@/lib/members";
import { toolDescription } from "@/lib/seo";
import { SITE_NAME, SITE_URL } from "@/lib/site";

export const revalidate = 21600;

/** The catalog as compact Markdown (the 100 most popular sites while full access needs an account), one block per site, English with Chinese tagline. */
export async function GET() {
  const gated = await gateOn();
  const tools = await prisma.tool.findMany({
    where: { status: "PUBLISHED" },
    orderBy: { views: "desc" },
    take: gated ? 100 : 5000,
    include: { category: { select: { name: true } } },
  });
  const blocks = tools.map((t) => {
    return [
      `## ${t.name}`,
      `${ts(t.tagline, "en")} / ${ts(t.tagline, "zh")}`,
      `- Page: ${SITE_URL}/en/sites/${t.slug}`,
      `- Website: ${t.url}`,
      `- Category: ${ts(t.category.name, "en")}`,
      `- Time: ${t.minutes} min; Moods: ${t.moods.join(", ")}; Sound: ${t.sound ? "yes" : "no"}; Site language: ${t.textLang}${t.warning ? `; Warning: ${t.warning}` : ""}`,
      `- Last verified: ${fmtDate(t.lastVerifiedAt ?? t.updatedAt, "en")}`,
      "",
      toolDescription(t, "en"),
      "",
    ].join("\n");
  });
  return text([`# ${SITE_NAME} - ${gated ? "most popular sites" : "full catalog"} (${tools.length} sites)`, "", ...blocks].join("\n"), "text/plain; charset=utf-8", 21600);
}
