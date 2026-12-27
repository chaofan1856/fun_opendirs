// Admin → 新建网站: create a site by hand, without the AI pipeline. An optional "从网站读取" step fetches
// the site and reads its title, meta description and icon (plain HTML parsing, no AI) to prefill the form.
import "server-only";
import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { cleanLocalized } from "./admin-content";
import { prisma } from "./db";
import { LOCALIZED_FIELDS as LOCALIZED, MINUTES, MOODS, TEXT_LANGS, TOOL_EDIT_KEYS, WARNINGS, isMinutes, isMood } from "./fun";
import { pushUrls, toolUrls } from "./indexing";
import { extract } from "./ingest/extract";
import { fetchPage } from "./ingest/fetch";
import { uniqueSlug } from "./ingest/pipeline";
import { refreshToolPages } from "./revalidate";
import { domainKey, normalizeUrl } from "./url";

/** The facts a visitor sees before opening a site. Only keys present in `d` are returned; bad values are refused. */
export function parseFunFields(d: Record<string, unknown>) {
  const out: { minutes?: number; moods?: string[]; sound?: boolean; signup?: boolean; warning?: string | null; textLang?: string } = {};
  if ("minutes" in d) {
    if (!isMinutes(Number(d.minutes))) throw new Error(`时长只能是 ${MINUTES.join(" / ")}（分钟）`);
    out.minutes = Number(d.minutes);
  }
  if ("moods" in d) {
    const list = Array.isArray(d.moods) ? [...new Set(d.moods.map(String))] : [];
    if (!list.every(isMood)) throw new Error(`心情只能是 ${MOODS.join(" / ")}`);
    out.moods = list;
  }
  if ("sound" in d) out.sound = Boolean(d.sound);
  if ("signup" in d) out.signup = Boolean(d.signup);
  if ("warning" in d) {
    const w = d.warning ? String(d.warning) : null;
    if (w && !(WARNINGS as readonly string[]).includes(w)) throw new Error(`内容提醒只能是 ${WARNINGS.join(" / ")}`);
    out.warning = w;
  }
  if ("textLang" in d) {
    if (!(TEXT_LANGS as readonly unknown[]).includes(d.textLang)) throw new Error(`网站语言只能是 ${TEXT_LANGS.join(" / ")}`);
    out.textLang = String(d.textLang);
  }
  return out;
}

function parseUrl(raw: unknown) {
  try {
    const url = normalizeUrl(String(raw ?? ""));
    if (!/^https?:\/\/[^/]+\.[^/]+/.test(url)) throw new Error();
    return { url, domain: domainKey(url) };
  } catch {
    throw new Error("网站地址不正确，例如 https://example.com");
  }
}

/** Official site URL from the editor, normalized; throws on anything that is not an http(s) address. */
export function toolUrl(raw: unknown) {
  return parseUrl(raw).url;
}

async function assertNotListed(domain: string) {
  const dup = await prisma.tool.findUnique({ where: { domain }, select: { slug: true, name: true, status: true } });
  if (dup) throw new Error(`这个网站已经收录过了：${dup.name}（/zh/sites/${dup.slug}，状态 ${dup.status}）`);
}

/** Reads the site's own title, description and icon to prefill the form (no AI). */
export async function prefillTool(rawUrl: unknown) {
  const { url, domain } = parseUrl(rawUrl);
  await assertNotListed(domain);
  const page = await fetchPage(url, 15000).catch((e) => {
    throw new Error(`读取网站失败：${(e as Error).message}`);
  });
  if (page.status >= 400 || !page.html) throw new Error(`读取网站失败：HTTP ${page.status}（可以直接手动填写）`);
  const x = extract(page.html, page.finalUrl);
  const finalDomain = domainKey(page.finalUrl);
  if (finalDomain !== domain) await assertNotListed(finalDomain);
  // "Acme – AI writing assistant | Acme" → name "Acme", tagline "AI writing assistant"
  const title = (x.ogTitle || x.title).trim();
  const [head, ...rest] = title.split(/\s+[|–—-]\s+|:\s+/);
  const zh = x.signals.hasChinese;
  const text = (s: string) => (s ? { [zh ? "zh" : "en"]: s } : {});
  // tagline: the title's subtitle, else the description's first sentence, cut at a word boundary
  const firstSentence = x.description.split(/(?<=[.!?。！？])\s*/)[0] ?? "";
  const short = (s: string) => (s.length <= 120 ? s : s.slice(0, 120).replace(/[\s,，、;；:：-]+\S*$/, "") + "…");
  return {
    url: normalizeUrl(page.finalUrl),
    name: (head || title).slice(0, 60),
    logoUrl: x.icon,
    tagline: text(short(rest.join(" – ") || firstSentence)),
    description: text(x.description),
    imageUrl: x.ogImage,
    textLang: zh ? "zh" : "en",
  };
}

/** Logo link from the form: "" clears it, anything other than an http(s) URL is refused. */
export function parseLogoUrl(v: unknown, label = "Logo"): string | null {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s) return null;
  if (!/^https?:\/\/\S+$/i.test(s)) throw new Error(label + " 地址要以 http:// 或 https:// 开头");
  return s;
}

/** Tag ids from the form that exist (unknown ids are dropped instead of failing the save). */
export async function existingTagIds(v: unknown): Promise<number[]> {
  const ids = Array.isArray(v) ? [...new Set((v as unknown[]).map(Number).filter((n) => Number.isInteger(n) && n > 0))] : [];
  if (!ids.length) return [];
  return (await prisma.tag.findMany({ where: { id: { in: ids } }, select: { id: true } })).map((t) => t.id);
}

/** Creates a tool straight from the admin form. `publish` puts it live; otherwise it waits in 待审核. */
export async function createToolManual(b: Record<string, unknown>) {
  const d = (b.data ?? {}) as Record<string, unknown>;
  const unknown = Object.keys(d).filter((k) => !(TOOL_EDIT_KEYS as readonly string[]).includes(k));
  if (unknown.length) throw new Error(`不支持的字段：${unknown.join(", ")}`);
  const facts = parseFunFields(d);
  const name = String(d.name ?? "").trim().slice(0, 80);
  if (!name) throw new Error("请填写名称");
  const { url, domain } = parseUrl(d.url);
  await assertNotListed(domain);
  const categoryId = Number(d.categoryId);
  if (!categoryId || !(await prisma.category.findUnique({ where: { id: categoryId }, select: { id: true } }))) throw new Error("请选择分类");

  const text: Partial<Record<(typeof LOCALIZED)[number], Prisma.InputJsonValue>> = {};
  for (const k of LOCALIZED) text[k] = cleanLocalized(d[k]) as Prisma.InputJsonValue;
  const has = (v: unknown) => Object.keys((v as object) ?? {}).length > 0;
  if (!has(text.tagline) || !has(text.description)) throw new Error("请至少用一种语言填写「一句话介绍」和「介绍」");

  const logoUrl = parseLogoUrl(d.logoUrl);
  const tagIds = await existingTagIds(d.tagIds);
  const imageUrl = parseLogoUrl(d.imageUrl, "封面图");
  const publish = Boolean(b.publish);
  const now = new Date();

  const tool = await prisma.tool.create({
    data: {
      slug: await uniqueSlug(name, url),
      name,
      url,
      domain,
      logoUrl,
      tagline: text.tagline!,
      description: text.description!,
      howto: text.howto ?? {},
      ...facts,
      imageUrl,
      featured: Boolean(d.featured),
      categoryId,
      tags: tagIds.length ? { create: tagIds.map((tagId) => ({ tagId })) } : undefined,
      status: publish ? "PUBLISHED" : "PENDING",
      source: "ADMIN",
      lastVerifiedAt: now,
      publishedAt: publish ? now : null,
    },
    select: { id: true, slug: true, status: true },
  });
  refreshToolPages(tool.slug); // also when pending: its URL may be cached as a 404 from before
  if (publish) {
    revalidatePath("/[locale]", "layout");
    after(() => pushUrls(toolUrls(tool.slug)).then(() => {}));
  }
  return tool;
}
