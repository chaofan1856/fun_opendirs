import "server-only";
import { factRows } from "@/components/KeyFacts";
import { fmtDate, getDict, hasLocale, ts } from "./i18n";
import type { ToolFull } from "./queries";
import { toolDescription } from "./seo";
import { abs, type Locale } from "./site";

/** Compact, citation-friendly Markdown for one tool (served at /{locale}/sites/{slug}.md and in llms-full.txt). */
export function toolMarkdown(tool: ToolFull, similar: { name: string; slug: string }[], locale: Locale) {
  const d = getDict(locale);
  const url = abs(`/${locale}/sites/${tool.slug}`);
  const lines: string[] = [];
  lines.push(`# ${tool.name}`, "");
  lines.push(`> ${ts(tool.tagline, locale)}`, "");
  lines.push(`- ${d.website}: ${tool.url}`);
  lines.push(`- ${d.sourcePage}: ${url}`);
  for (const r of factRows(tool, locale)) lines.push(`- ${r.label}: ${r.value}`);
  lines.push("");
  lines.push(`## ${d.whyFun}`, "", toolDescription(tool, locale), "");
  if (hasLocale(tool.howto, locale)) lines.push(`## ${d.howToPlay}`, "", ts(tool.howto, locale), "");
  if (similar.length) lines.push(`## ${d.similar}`, "", ...similar.map((a) => `- [${a.name}](${abs(`/${locale}/sites/${a.slug}.md`)})`), "");
  lines.push(`_${d.lastVerified}: ${fmtDate(tool.lastVerifiedAt ?? tool.updatedAt, locale)}_`);
  return lines.join("\n");
}
