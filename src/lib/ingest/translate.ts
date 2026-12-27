// Fill missing locales of a tool's text fields with Claude. Pages in a locale without a translation
// fall back to English and are marked noindex (canonical -> /en), so untranslated pages never
// compete with the original in search results.
import { z } from "zod";
import { aiEnabled, structured } from "../claude";
import { prisma } from "../db";
import { hasLocale } from "../i18n";
import { LOCALES, LOCALE_META, type Locale } from "../site";

const FIELDS = ["tagline", "description", "howto"] as const;
type Field = (typeof FIELDS)[number];

export function missingLocales(tool: { description: unknown }): Locale[] {
  return LOCALES.filter((l) => !hasLocale(tool.description, l));
}

export async function translateTool(toolId: number, only?: Locale[]) {
  if (!(await aiEnabled())) return { toolId, translated: [] as Locale[], skipped: "AI 接口未配置" };
  const tool = await prisma.tool.findUnique({ where: { id: toolId } });
  if (!tool) return { toolId, translated: [] as Locale[], skipped: "not found" };
  const targets = (only ?? missingLocales(tool)).filter((l) => l !== "en");
  if (!targets.length) return { toolId, translated: [] as Locale[] };

  const src = Object.fromEntries(FIELDS.map((f) => [f, (tool[f] as Record<string, unknown> | null)?.en ?? null])) as Record<Field, unknown>;
  const Per = z.object({
    tagline: z.string(),
    description: z.string(),
    howto: z.string(),
  });
  const done: Locale[] = [];
  // a few locales per request keeps outputs short and lets partial progress persist
  for (let i = 0; i < targets.length; i += 4) {
    const batch = targets.slice(i, i + 4);
    const Schema = z.object(Object.fromEntries(batch.map((l) => [l, Per])) as Record<string, typeof Per>);
    const out = await structured({
      schema: Schema,
      effort: "low",
      maxTokens: 12000,
      system: [
        "You localise listings for a directory of fun websites. Translate naturally for native readers, keep it factual and the same length or shorter.",
        "Keep site names and brand names unchanged. No hype, no emojis. If a source field is null or empty, return an empty string for it.",
      ].join("\n"),
      prompt: `Target locales: ${batch.map((l) => `${l} (${LOCALE_META[l].english})`).join(", ")}\n\nSource (English) for "${tool.name}":\n${JSON.stringify(src, null, 2)}`,
    });
    const fresh = await prisma.tool.findUnique({ where: { id: toolId } });
    if (!fresh) break;
    const data: Record<string, object> = {};
    for (const f of FIELDS) {
      const cur = { ...((fresh[f] as object | null) ?? {}) } as Record<string, unknown>;
      for (const l of batch) {
        const v = (out as Record<string, z.infer<typeof Per>>)[l]?.[f];
        if (v && src[f]) cur[l] = v;
      }
      data[f] = cur;
    }
    await prisma.tool.update({ where: { id: toolId }, data });
    done.push(...batch);
  }
  return { toolId, translated: done };
}

/** Translate every published tool that is missing at least one locale. */
export async function translateAll(limit = 20) {
  const tools = await prisma.tool.findMany({ where: { status: "PUBLISHED" }, select: { id: true, description: true }, orderBy: { views: "desc" } });
  const todo = tools.filter((t) => missingLocales(t).some((l) => l !== "en")).slice(0, limit);
  const results = [];
  for (const t of todo) {
    try {
      results.push(await translateTool(t.id));
    } catch (e) {
      results.push({ toolId: t.id, translated: [], error: (e as Error).message });
    }
  }
  return { pending: tools.filter((t) => missingLocales(t).some((l) => l !== "en")).length, results };
}
