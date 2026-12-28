import "server-only";
import { SHIELD_DEFAULTS, reloadShieldSetting } from "./shield";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { postLocales } from "./blog";
import { DEFAULT_MODEL, aiEnabled, getAiConfig, resetAiConfig, structured, testAi, type AiConfig, type AiSetting } from "./claude";
import { prisma } from "./db";
import { type AnalyticsSetting, clearVisitCache, getAnalyticsSetting, normalizePropertyId, parseServiceAccount } from "./ga";
import { getPushConfig, isLocalSite, pushUrls } from "./indexing";
import { getDict } from "./i18n";
import { CHANNEL_TYPES, FAQ_PAGES, type FaqItem } from "./settings";
import { LOCALES, LOCALE_META, SITE_URL, type Locale } from "./site";
import { toolPaths } from "./url";

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
type L = Record<string, string>;

/** Keep only non-empty localized strings so an empty form field never shadows the English fallback. */
function clean(v: unknown): L {
  const out: L = {};
  for (const [k, s] of Object.entries((v as L) ?? {})) if (typeof s === "string" && s.trim()) out[k] = s.trim();
  return out;
}

// ---------------------------------------------------------------- posts

export async function listPostsAdmin() {
  return prisma.post.findMany({
    orderBy: [{ status: "asc" }, { updatedAt: "desc" }],
    select: { id: true, slug: true, title: true, status: true, featured: true, publishedAt: true, updatedAt: true, views: true, hubId: true, content: true },
  }).then((rows) => rows.map(({ content, ...r }) => ({ ...r, locales: Object.keys((content as object) ?? {}) })));
}

export async function getPostAdmin(id: number) {
  return prisma.post.findUnique({ where: { id }, include: { tools: { select: { id: true } } } });
}

export async function savePost(b: Record<string, unknown>) {
  const slug = String(b.slug || "").trim();
  if (!SLUG.test(slug)) throw new Error("slug 只能包含小写字母、数字和连字符");
  const title = clean(b.title);
  if (!title.en && !title.zh) throw new Error("至少填写中文或英文标题");
  const status = b.status === "PUBLISHED" ? "PUBLISHED" : "DRAFT";
  const prev = b.id ? await prisma.post.findUnique({ where: { id: Number(b.id) }, select: { status: true, publishedAt: true, slug: true } }) : null;
  const publishedAt = b.publishedAt ? new Date(String(b.publishedAt)) : status === "PUBLISHED" ? prev?.publishedAt ?? new Date() : prev?.publishedAt ?? null;
  const toolIds = Array.isArray(b.toolIds) ? (b.toolIds as unknown[]).map(Number).filter(Boolean) : [];
  const data = {
    slug,
    title,
    excerpt: clean(b.excerpt),
    content: clean(b.content),
    coverUrl: (b.coverUrl as string) || null,
    author: String(b.author || "opendirs fun editors"),
    keywords: Array.isArray(b.keywords) ? (b.keywords as string[]).map(String).filter(Boolean) : [],
    status: status as "PUBLISHED" | "DRAFT",
    featured: Boolean(b.featured),
    hubId: b.hubId ? Number(b.hubId) : null,
    publishedAt,
  };
  const post = b.id
    ? await prisma.post.update({ where: { id: Number(b.id) }, data: { ...data, tools: { set: toolIds.map((id) => ({ id })) } } })
    : await prisma.post.create({ data: { ...data, tools: { connect: toolIds.map((id) => ({ id })) } } });
  revalidatePath("/[locale]", "layout");
  // tell search engines about new / changed public articles
  if (status === "PUBLISHED" && publishedAt && publishedAt <= new Date()) {
    const urls = postLocales(post).map((l) => `${SITE_URL}/${l}/blog/${post.slug}`);
    pushUrls(urls).catch(() => {});
  }
  if (prev?.status === "PUBLISHED" && (status !== "PUBLISHED" || prev.slug !== slug)) pushUrls([`${SITE_URL}/en/blog/${prev.slug}`]).catch(() => {});
  return { id: post.id };
}

export async function deletePost(id: number) {
  const p = await prisma.post.delete({ where: { id } });
  revalidatePath("/[locale]", "layout");
  if (p.status === "PUBLISHED") pushUrls([`${SITE_URL}/en/blog/${p.slug}`]).catch(() => {});
}

const Loc = z.object({ en: z.string(), zh: z.string() });
const DraftSchema = z.object({
  slug: z.string().describe("lowercase-hyphenated English slug, 3-8 words"),
  title: Loc.describe("Title, <= 70 chars in English, <= 36 chars in Chinese"),
  excerpt: Loc.describe("Answer-first summary in 1-2 sentences (<= 160 chars en / 80 chars zh); state the direct answer"),
  content: Loc.describe("Markdown body. Use ## and ### headings, short paragraphs, bullet lists and one comparison table. Put each recommended tool on its own line as {{tool:slug}} right after its heading."),
  keywords: z.array(z.string()).describe("5-8 search keywords"),
  toolSlugs: z.array(z.string()).describe("slugs of every tool the article recommends, only from the provided list"),
});

/** Drafts an article (en + zh) from the verified listing data. Always saved as DRAFT for an editor to check. */
export async function aiDraftPost(topic: string, hubId?: number) {
  if (!(await aiEnabled())) throw new Error("未配置 AI 接口（后台 → 站点设置 → AI 接口），无法使用 AI 写作");
  if (!topic.trim()) throw new Error("请输入主题");
  const tools = await prisma.tool.findMany({
    where: { status: "PUBLISHED" },
    orderBy: { views: "desc" },
    take: 300,
    select: { slug: true, name: true, tagline: true, minutes: true, moods: true, sound: true, category: { select: { slug: true } } },
  });
  const catalog = tools
    .map((t) => `${t.slug} | ${t.name} | ${t.category.slug} | ${(t.tagline as L).en ?? ""} | minutes=${t.minutes} moods=${t.moods.join("/")}${t.sound ? " sound" : ""}`)
    .join("\n");
  const draft = await structured({
    schema: DraftSchema,
    effort: "medium",
    maxTokens: 16000,
    system:
      "You are the editor of a directory of fun websites. Write short, warm articles that help people find something enjoyable to open. " +
      "Only state facts that appear in the catalog provided; do not invent user numbers, dates or authors. " +
      "Say in the first lines what the reader will find, then introduce each site and why it is fun. Write the Chinese version natively, not as a literal translation. No superlatives, no emojis. " +
      "Recommend 4-8 sites, all from the catalog.",
    prompt: `Topic: ${topic}\n\nCatalog (slug | name | category | tagline | facts):\n${catalog}`,
  });
  const known = new Map(tools.map((t) => [t.slug, t]));
  const toolSlugs = draft.toolSlugs.filter((s) => known.has(s));
  // drop embeds that point at tools we don't list
  const strip = (md: string) => md.replace(/^\s*\{\{tool:([a-z0-9-]+)\}\}\s*$/gm, (m, s) => (known.has(s) ? m : ""));
  let slug = draft.slug.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || `post-${Date.now()}`;
  if (await prisma.post.findUnique({ where: { slug } })) slug = `${slug}-${Date.now().toString(36)}`;
  const ids = await prisma.tool.findMany({ where: { slug: { in: toolSlugs } }, select: { id: true } });
  const post = await prisma.post.create({
    data: {
      slug,
      title: draft.title,
      excerpt: draft.excerpt,
      content: { en: strip(draft.content.en), zh: strip(draft.content.zh) },
      keywords: draft.keywords,
      status: "DRAFT",
      hubId: hubId || null,
      tools: { connect: ids },
    },
  });
  return { id: post.id, slug };
}

// ---------------------------------------------------------------- hubs

export async function listHubsAdmin() {
  return prisma.hub.findMany({
    orderBy: [{ sort: "asc" }, { id: "asc" }],
    include: {
      sections: {
        orderBy: [{ sort: "asc" }, { id: "asc" }],
        include: {
          items: {
            orderBy: [{ sort: "asc" }, { addedAt: "asc" }],
            select: { tool: { select: { id: true, slug: true, name: true, logoUrl: true, status: true, tagline: true, category: { select: { name: true, icon: true } } } } },
          },
        },
      },
      _count: { select: { posts: true } },
    },
  });
}

/** Catalog search for the hub editor: name, slug, domain or tagline; published and pending tools only. */
export async function searchToolsAdmin(q: string, exclude: number[] = []) {
  const term = q.trim();
  if (!term) return [];
  const esc = term.replace(/[%_\\]/g, (c) => "\\" + c);
  const like = `%${esc}%`;
  const prefix = `${esc}%`;
  const ids = await prisma.$queryRaw<{ id: number }[]>`
    SELECT id FROM "Tool"
    WHERE status IN ('PUBLISHED', 'PENDING')
      AND (name ILIKE ${like} OR slug ILIKE ${like} OR domain ILIKE ${like} OR tagline::text ILIKE ${like})
    ORDER BY (lower(name) = lower(${term})) DESC, (name ILIKE ${prefix}) DESC, views DESC
    LIMIT 30`;
  const skip = new Set(exclude);
  const rows = await prisma.tool.findMany({
    where: { id: { in: ids.map((r) => r.id).filter((id) => !skip.has(id)) } },
    select: { id: true, slug: true, name: true, logoUrl: true, url: true, affiliateUrl: true, status: true, tagline: true, category: { select: { name: true, icon: true } } },
  });
  const order = new Map(ids.map((r, i) => [r.id, i]));
  return rows.sort((x, y) => order.get(x.id)! - order.get(y.id)!).slice(0, 20);
}

export async function saveHub(b: Record<string, unknown>) {
  const slug = String(b.slug || "").trim();
  if (!SLUG.test(slug)) throw new Error("slug 只能包含小写字母、数字和连字符，例如 ecommerce");
  const name = clean(b.name);
  if (!name.en && !name.zh) throw new Error("至少填写中文或英文名称");
  const faqs: Record<string, { q: string; a: string }[]> = {};
  for (const [l, list] of Object.entries((b.faqs as Record<string, { q: string; a: string }[]>) ?? {})) {
    const ok = (list ?? []).filter((f) => f?.q?.trim() && f?.a?.trim()).map((f) => ({ q: f.q.trim(), a: f.a.trim() }));
    if (ok.length) faqs[l] = ok;
  }
  const data = {
    slug,
    name,
    tagline: clean(b.tagline),
    description: clean(b.description),
    faqs,
    icon: String(b.icon || "🧭").slice(0, 8),
    hue: Math.max(0, Math.min(360, Number(b.hue) || 250)),
    sort: Number(b.sort) || 0,
    enabled: b.enabled !== false,
    showInNav: b.showInNav !== false,
  };
  const hub = b.id ? await prisma.hub.update({ where: { id: Number(b.id) }, data }) : await prisma.hub.create({ data });
  revalidatePath("/[locale]", "layout");
  if (hub.enabled) pushUrls([`${SITE_URL}/en/lists/${hub.slug}`, `${SITE_URL}/zh/lists/${hub.slug}`]).catch(() => {});
  return { id: hub.id };
}

export async function deleteHub(id: number) {
  await prisma.hub.delete({ where: { id } });
  revalidatePath("/[locale]", "layout");
}

export async function saveSection(b: Record<string, unknown>) {
  const name = clean(b.name);
  if (!name.en && !name.zh) throw new Error("请填写分组名称");
  const data = { name, sort: Number(b.sort) || 0 };
  if (b.id) await prisma.hubSection.update({ where: { id: Number(b.id) }, data });
  else await prisma.hubSection.create({ data: { ...data, hubId: Number(b.hubId) } });
  revalidatePath("/[locale]", "layout");
  return { ok: true };
}

export async function deleteSection(id: number) {
  await prisma.hubSection.delete({ where: { id } }); // only the group and its placements; the tools stay on the site
  revalidatePath("/[locale]", "layout");
}

/** Adds catalog tools to the end of a group (tools already in it are skipped). */
export async function addSectionTools(sectionId: number, toolIds: number[]) {
  const ids = [...new Set(toolIds.map(Number).filter(Boolean))];
  if (!ids.length) throw new Error("请选择要添加的网站");
  const last = await prisma.hubSectionTool.aggregate({ where: { sectionId }, _max: { sort: true } });
  const start = (last._max.sort ?? -1) + 1;
  const r = await prisma.hubSectionTool.createMany({ data: ids.map((toolId, i) => ({ sectionId, toolId, sort: start + i })), skipDuplicates: true });
  revalidatePath("/[locale]", "layout");
  return { added: r.count };
}

/** Removes a tool from this group only. The tool itself and its other placements are untouched. */
export async function removeSectionTool(sectionId: number, toolId: number) {
  await prisma.hubSectionTool.deleteMany({ where: { sectionId, toolId } });
  revalidatePath("/[locale]", "layout");
  return { ok: true };
}

/** Saves the display order of a group: toolIds in the new order. */
export async function reorderSection(sectionId: number, toolIds: number[]) {
  await prisma.$transaction(toolIds.map((toolId, i) => prisma.hubSectionTool.updateMany({ where: { sectionId, toolId: Number(toolId) }, data: { sort: i } })));
  revalidatePath("/[locale]", "layout");
  return { ok: true };
}

// ---------------------------------------------------------------- affiliate links

/** Tools for the affiliate screen. filter: "set" (has a link), "unset", or "all"; q matches name, slug or domain. */
export async function listAffiliates(q: string) {
  const term = q.trim();
  // only tools that already have an affiliate link; new ones are added one by one from the search box
  return prisma.tool.findMany({
    where: {
      affiliateUrl: { not: null },
      ...(term
        ? { OR: [{ name: { contains: term, mode: "insensitive" as const } }, { slug: { contains: term.toLowerCase() } }, { domain: { contains: term.toLowerCase() } }, { affiliateNote: { contains: term, mode: "insensitive" as const } }] }
        : {}),
    },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: 500,
    select: { id: true, slug: true, name: true, logoUrl: true, url: true, status: true, affiliateUrl: true, affiliateNote: true, clicks: true, updatedAt: true, category: { select: { name: true, icon: true } } },
  });
}

/**
 * Tools worth an affiliate link: the most clicked published tools ("访问官网" clicks) that do not have one yet.
 * Apply to their partner programmes in this order.
 */
export async function affiliateCandidates() {
  return prisma.tool.findMany({
    where: { status: "PUBLISHED", affiliateUrl: null, clicks: { gt: 0 } },
    orderBy: [{ clicks: "desc" }, { views: "desc" }],
    take: 50,
    select: { id: true, slug: true, name: true, logoUrl: true, url: true, clicks: true, views: true, category: { select: { name: true, icon: true } } },
  });
}

/** Sets (or clears, when empty) a tool's affiliate link. The official url is never changed. */
export async function setAffiliate(id: number, affiliateUrl: unknown, affiliateNote: unknown) {
  const link = String(affiliateUrl ?? "").trim();
  if (link) {
    let u: URL;
    try {
      u = new URL(link);
    } catch {
      throw new Error("联盟链接格式不正确，需以 https:// 开头");
    }
    if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("联盟链接需以 https:// 或 http:// 开头");
  }
  const tool = await prisma.tool.update({
    where: { id },
    data: { affiliateUrl: link || null, affiliateNote: String(affiliateNote ?? "").trim().slice(0, 500) || null },
    select: { slug: true },
  });
  for (const p of toolPaths(tool.slug, LOCALES)) revalidatePath(p);
  return { ok: true };
}

// ---------------------------------------------------------------- ad requests

export async function listInquiries() {
  return prisma.adInquiry.findMany({ orderBy: [{ createdAt: "desc" }], take: 300 });
}

export async function updateInquiry(id: number, data: { status?: string; adminNote?: string }) {
  const status = ["NEW", "CONTACTED", "WON", "CLOSED"].includes(String(data.status)) ? (data.status as "NEW") : undefined;
  await prisma.adInquiry.update({ where: { id }, data: { ...(status ? { status } : {}), ...(data.adminNote !== undefined ? { adminNote: String(data.adminNote).slice(0, 1000) } : {}) } });
  return { ok: true };
}

export async function deleteInquiry(id: number) {
  await prisma.adInquiry.delete({ where: { id } });
  return { ok: true };
}

// ---------------------------------------------------------------- settings

/** Accepts a full URL or a bare @handle and returns an https URL (or undefined when empty). */
function normalizeAccount(raw: unknown, base: string): string | undefined {
  const v = String(raw ?? "").trim();
  if (!v) return undefined;
  if (/^https?:\/\//i.test(v)) {
    const url = v.replace(/^http:/i, "https:").replace(/^https:\/\/(www\.)?twitter\.com\//i, "https://x.com/");
    // the link must point at the platform the field is for (catches e.g. a Telegram link pasted into the YouTube field)
    const want = new URL(base).hostname.replace(/^www\./, "");
    let host = "";
    try {
      host = new URL(url).hostname.replace(/^(www|m)\./, "");
    } catch {
      throw new Error(`无效的链接：${v}`);
    }
    const ok = host === want || (want === "youtube.com" && host === "youtu.be") || (want === "t.me" && host === "telegram.me");
    if (!ok) throw new Error(`链接 ${v} 不是 ${want} 的地址，请检查是否填错了栏位`);
    return url;
  }
  const handle = v.replace(/^@/, "");
  if (!/^[A-Za-z0-9_.+-]{2,64}$/.test(handle)) throw new Error(`无效的账号：${v}`);
  return base + handle;
}

// ---------------------------------------------------------------- FAQ blocks

/** The built-in FAQ text per page and locale, shown in the editor and used when a language has no custom list. */
export function faqDefaults() {
  const pick = (page: (typeof FAQ_PAGES)[number], l: Locale) => getDict(l).homeFaq;
  return Object.fromEntries(FAQ_PAGES.map((p) => [p, Object.fromEntries(LOCALES.map((l) => [l, pick(p, l)]))]));
}

function cleanFaqs(v: unknown): FaqItem[] {
  return (Array.isArray(v) ? v : [])
    .map((f) => ({ q: String(f?.q ?? "").trim().slice(0, 300), a: String(f?.a ?? "").trim().slice(0, 2000) }))
    .filter((f) => f.q && f.a)
    .slice(0, 30);
}

/** Translates one language's FAQ list into the other site languages. Returns the drafts; nothing is saved. */
export async function translateFaq(from: string, items: unknown) {
  if (!(await aiEnabled())) throw new Error("未配置 AI 接口（后台 → 站点设置 → AI 接口），无法使用 AI 翻译");
  const src = cleanFaqs(items);
  if (!src.length) throw new Error("请先填写要翻译的问题和回答");
  if (!(LOCALES as readonly string[]).includes(from)) throw new Error("Unknown language");
  const targets = LOCALES.filter((l) => l !== from);
  const Item = z.object({ q: z.string(), a: z.string() });
  const schema = z.object(Object.fromEntries(targets.map((l) => [l, z.array(Item)])) as Record<Locale, z.ZodArray<typeof Item>>);
  const out = await structured({
    schema,
    effort: "low",
    maxTokens: 32000,
    system:
      "You translate the FAQ of opendirs fun, a directory of fun websites. Translate naturally for native readers of each language, keep the same number and order of items, " +
      "keep brand and product names (opendirs fun, opendirs...) unchanged, and keep placeholders in curly braces such as {tools} exactly as they are.",
    prompt: `Source language: ${LOCALE_META[from as Locale].english}\nTarget languages (JSON keys): ${targets.map((l) => `${l} = ${LOCALE_META[l].english}`).join(", ")}\n\nFAQ:\n${JSON.stringify(src, null, 1)}`,
  });
  return Object.fromEntries(targets.map((l) => [l, cleanFaqs(out[l])]));
}

/** "sk-or-v1-…a1b2": enough to recognise a key, never the key itself. */
function maskKey(k?: string) {
  return k ? `${k.slice(0, 8)}…${k.slice(-4)}` : "";
}

// ---------------------------------------------------------------- SEO

/** SEO settings for the admin; the Baidu token is masked. */
export async function getSeoAdmin() {
  const row = await prisma.setting.findUnique({ where: { key: "seo" } });
  const s = (row?.value ?? {}) as Record<string, unknown>;
  const cfg = await getPushConfig();
  const tok = String(s.baiduToken ?? "");
  const logs = await prisma.indexingLog.findMany({ orderBy: { createdAt: "desc" }, take: 50 });
  return {
    indexNowKey: String(s.indexNowKey ?? ""),
    hasBaiduToken: Boolean(tok),
    baiduTokenHint: tok ? `${tok.slice(0, 3)}…${tok.slice(-3)}` : "",
    baiduSite: String(s.baiduSite ?? ""),
    googleVerify: String(s.googleVerify ?? ""),
    bingVerify: String(s.bingVerify ?? ""),
    baiduVerify: String(s.baiduVerify ?? ""),
    title: (s.title ?? {}) as L,
    description: (s.description ?? {}) as L,
    // what is actually in effect (admin value or .env fallback)
    active: { indexNow: Boolean(cfg.indexNowKey), baidu: Boolean(cfg.baiduToken), indexNowFromEnv: !s.indexNowKey && Boolean(process.env.INDEXNOW_KEY), baiduFromEnv: !tok && Boolean(process.env.BAIDU_PUSH_TOKEN) },
    siteUrl: SITE_URL,
    local: isLocalSite(),
    logs,
  };
}

/** Pushes pasted URLs (one per line) to IndexNow and Baidu. Only this site's URLs are accepted. */
export async function pushUrlsManual(text: unknown) {
  const urls = [...new Set(String(text ?? "").split(/\s+/).map((u) => u.trim()).filter(Boolean))];
  const own = urls.filter((u) => u.startsWith(SITE_URL + "/") || u === SITE_URL);
  if (!own.length) throw new Error(`请填写本站的网址（以 ${SITE_URL} 开头），每行一个`);
  if (own.length > 2000) throw new Error("一次最多推送 2000 个网址");
  const r = await pushUrls(own);
  if (r.skipped) throw new Error(isLocalSite() ? "当前是本地环境（网址是 localhost），搜索引擎访问不到，不会推送。请在线上后台操作。" : "没有可推送的网址");
  return { pushed: own.length, ignored: urls.length - own.length, results: r.results };
}

/** Homepage in every language: a quick end-to-end check of the push setup. */
export async function pushHomepages() {
  return pushUrlsManual(LOCALES.map((l) => `${SITE_URL}/${l}`).join("\n"));
}

// ---------------------------------------------------------------- visit statistics (Google Analytics 4)

/** Analytics settings for the admin: the service-account key itself is never sent back, only its email. */
export async function getAnalyticsAdmin() {
  const s = await getAnalyticsSetting();
  let email = "";
  try {
    if (s.serviceAccount) email = parseServiceAccount(s.serviceAccount).client_email;
  } catch {}
  return { gaId: s.gaId ?? "", propertyId: s.propertyId ?? "", hasKey: Boolean(s.serviceAccount), serviceEmail: email, envGaId: !s.gaId && Boolean(process.env.NEXT_PUBLIC_GA_ID) };
}

export async function saveAnalytics(b: Record<string, unknown>) {
  const prev = await getAnalyticsSetting();
  const gaId = String(b.gaId ?? "").trim().toUpperCase();
  if (gaId && !/^G-[A-Z0-9]{4,20}$/.test(gaId)) throw new Error("衡量 ID 格式应为 G- 开头，例如 G-ABC123XYZ（在 GA → 管理 → 数据流 → 网站里查看）");
  const propertyId = normalizePropertyId(String(b.propertyId ?? ""));
  if (propertyId && !/^\d{5,15}$/.test(propertyId)) throw new Error("媒体资源 ID 是一串纯数字（GA → 管理 → 媒体资源设置），不是 G- 开头的衡量 ID");
  const typed = String(b.serviceAccount ?? "").trim();
  if (typed) parseServiceAccount(typed); // validates, throws a readable error
  const serviceAccount = b.clearKey ? undefined : typed || prev.serviceAccount;
  const v: AnalyticsSetting = { ...(gaId ? { gaId } : {}), ...(propertyId ? { propertyId } : {}), ...(serviceAccount ? { serviceAccount } : {}) };
  await prisma.setting.upsert({ where: { key: "analytics" }, update: { value: v }, create: { key: "analytics", value: v } });
  clearVisitCache();
  revalidatePath("/[locale]", "layout"); // the tracking code is in the page layout
  return { ok: true };
}

export async function getSettingsAdmin() {
  const rows = await prisma.setting.findMany();
  const out: Record<string, unknown> = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  // the AI key never leaves the server: the editor gets a masked hint and whether one is saved
  const ai = (out.ai ?? {}) as AiSetting;
  const active = await getAiConfig();
  out.ai = {
    provider: ai.provider ?? "openrouter",
    model: ai.model ?? "",
    hasKey: Boolean(ai.apiKey),
    keyHint: maskKey(ai.apiKey),
    active: active ? { provider: active.provider, model: active.model, source: active.source } : null,
    defaults: DEFAULT_MODEL,
  };
  delete out.mail; // holds the Resend key; Admin → 邮件订阅 reads it masked through "mailSettings"
  return out;
}

/** Models offered by OpenRouter (public list), for the model picker. */
export async function listAiModels() {
  const res = await fetch("https://openrouter.ai/api/v1/models", { next: { revalidate: 3600 } });
  if (!res.ok) throw new Error("无法获取 OpenRouter 模型列表");
  const { data } = (await res.json()) as { data: { id: string; name: string; context_length: number; pricing: { prompt: string; completion: string }; supported_parameters?: string[] }[] };
  return data
    .filter((m) => !m.id.endsWith(":batch"))
    .map((m) => ({
      id: m.id,
      name: m.name,
      ctx: m.context_length,
      inUsd: Math.round(Number(m.pricing.prompt) * 1e8) / 100, // $ per million input tokens
      outUsd: Math.round(Number(m.pricing.completion) * 1e8) / 100,
      structured: (m.supported_parameters ?? []).includes("structured_outputs"),
    }));
}

/** Builds the config to test from the form, using the saved key when the key field was left empty. */
export async function testAiSetting(b: Record<string, unknown>) {
  const provider = b.provider === "anthropic" ? "anthropic" : "openrouter";
  const saved = ((await prisma.setting.findUnique({ where: { key: "ai" } }))?.value ?? {}) as AiSetting;
  const apiKey = String(b.apiKey || "").trim() || saved.apiKey || (provider === "openrouter" ? process.env.OPENROUTER_API_KEY : process.env.ANTHROPIC_API_KEY) || "";
  if (!apiKey) throw new Error("请先填写 API Key");
  const cfg: AiConfig = { provider, apiKey, model: String(b.model || "").trim() || DEFAULT_MODEL[provider], source: "admin" };
  return testAi(cfg);
}

export async function saveSetting(key: string, value: unknown) {
  let v: object;
  if (key === "contact") {
    const c = (value ?? {}) as { telegram?: string; email?: string; channels?: { type: string; value: string; label?: string }[]; qrUrl?: string; note?: L };
    const telegram = normalizeAccount(c.telegram, "https://t.me/");
    const email = c.email?.trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("邮箱格式不正确");
    const channels = (c.channels ?? [])
      .filter((x) => (CHANNEL_TYPES as readonly string[]).includes(x?.type) && x.value?.trim())
      .map((x) => ({ type: x.type, value: x.value.trim().slice(0, 200), ...(x.label?.trim() ? { label: x.label.trim().slice(0, 40) } : {}) }));
    const qrUrl = c.qrUrl?.trim();
    if (qrUrl && !/^(https?:\/\/|\/)/.test(qrUrl)) throw new Error("二维码图片地址需以 http(s):// 或 / 开头");
    v = { ...(telegram ? { telegram } : {}), ...(email ? { email } : {}), channels, ...(qrUrl ? { qrUrl } : {}), note: clean(c.note) };
  } else if (key === "social") {
    const links = ((value as { links?: { name: string; url: string }[] })?.links ?? [])
      .filter((x) => x?.name?.trim() && /^https?:\/\//.test(x?.url ?? ""))
      .map((x) => ({ name: x.name.trim().slice(0, 30), url: x.url.trim() }));
    const s = (value ?? {}) as { twitter?: string; telegram?: string; youtube?: string };
    const twitter = normalizeAccount(s.twitter, "https://x.com/");
    const telegram = normalizeAccount(s.telegram, "https://t.me/");
    const youtube = normalizeAccount(s.youtube, "https://www.youtube.com/@");
    v = { links, ...(twitter ? { twitter } : {}), ...(telegram ? { telegram } : {}), ...(youtube ? { youtube } : {}) };
  } else if (key === "ai") {
    const a = (value ?? {}) as AiSetting & { clearKey?: boolean };
    const prev = ((await prisma.setting.findUnique({ where: { key: "ai" } }))?.value ?? {}) as AiSetting;
    const provider = a.provider === "anthropic" ? "anthropic" : "openrouter";
    const typed = String(a.apiKey ?? "").trim();
    if (typed && /\s/.test(typed)) throw new Error("API Key 里不能有空格或换行");
    if (typed && provider === "openrouter" && !typed.startsWith("sk-or-")) throw new Error("OpenRouter 的 Key 以 sk-or- 开头，请检查是否填错");
    if (typed && provider === "anthropic" && !typed.startsWith("sk-ant-")) throw new Error("Anthropic 的 Key 以 sk-ant- 开头，请检查是否填错");
    // an empty key field keeps the saved key (unless the provider changed or it was cleared)
    const apiKey = a.clearKey ? undefined : typed || (prev.provider === provider || !prev.provider ? prev.apiKey : undefined);
    const model = String(a.model ?? "").trim().slice(0, 120);
    v = { provider, ...(apiKey ? { apiKey } : {}), ...(model ? { model } : {}) };
    await prisma.setting.upsert({ where: { key }, update: { value: v }, create: { key, value: v } });
    resetAiConfig();
    return { ok: true };
  } else if (key === "seo") {
    const prev = ((await prisma.setting.findUnique({ where: { key: "seo" } }))?.value ?? {}) as Record<string, unknown>;
    const a = (value ?? {}) as Record<string, unknown>;
    const str = (k: string) => String(a[k] ?? "").trim();
    const indexNowKey = str("indexNowKey");
    if (indexNowKey && !/^[A-Za-z0-9-]{8,128}$/.test(indexNowKey)) throw new Error("IndexNow 密钥只能是 8–128 位字母、数字或连字符，点「生成」自动创建一个");
    const typedToken = str("baiduToken");
    if (typedToken && !/^[A-Za-z0-9]{8,64}$/.test(typedToken)) throw new Error("百度推送 token 格式不正确，请从百度搜索资源平台的「普通收录 → API 提交」里复制");
    const baiduSite = str("baiduSite").replace(/\/$/, "");
    if (baiduSite && !/^https?:\/\/[^/\s]+$/.test(baiduSite)) throw new Error("百度站点要填完整的站点地址，例如 https://fun.opendirs.com（不带路径）");
    // a pasted <meta ... content="..."> tag is reduced to its content value
    const code = (k: string) => {
      const v = str(k);
      const m = v.match(/content=["']([^"']+)["']/i);
      const c = (m ? m[1] : v).trim();
      if (c && !/^[A-Za-z0-9_\-=.]{4,200}$/.test(c)) throw new Error("验证码格式不正确：只填 content 里的那串字符，或直接粘贴整段 meta 标签");
      return c;
    };
    const baiduToken = a.clearBaiduToken ? "" : typedToken || String(prev.baiduToken ?? "");
    const entries = { indexNowKey, baiduToken, baiduSite, googleVerify: code("googleVerify"), bingVerify: code("bingVerify"), baiduVerify: code("baiduVerify") };
    v = {
      ...Object.fromEntries(Object.entries(entries).filter(([, x]) => x)),
      title: clean(a.title),
      description: clean(a.description),
    };
  } else if (key === "monetization") {
    const m = (value ?? {}) as Record<string, unknown>;
    const fastPrice = String(m.fastPrice ?? "").trim().slice(0, 20);
    const fastPayUrl = String(m.fastPayUrl ?? "").trim();
    if (fastPayUrl && !/^https:\/\/\S+$/.test(fastPayUrl)) throw new Error("付款链接需以 https:// 开头");
    const fastEnabled = Boolean(m.fastEnabled);
    if (fastEnabled && (!fastPrice || !fastPayUrl)) throw new Error("开启认证收录前，请填写价格和付款链接");
    const freeDelayDays = Math.min(30, Math.max(0, Math.round(Number(m.freeDelayDays) || 0)));
    v = { fastEnabled, ...(fastPrice ? { fastPrice } : {}), ...(fastPayUrl ? { fastPayUrl } : {}), freeDelayDays };
  } else if (key === "shield") {
    const m = (value ?? {}) as Record<string, unknown>;
    const num = (k: keyof typeof SHIELD_DEFAULTS, lo: number, hi: number) => {
      const n = Math.round(Number(m[k]));
      return Number.isFinite(n) && n > 0 ? Math.min(hi, Math.max(lo, n)) : (SHIELD_DEFAULTS[k] as number);
    };
    const allowIps = [...new Set(String(Array.isArray(m.allowIps) ? m.allowIps.join("\n") : (m.allowIps ?? "")).split(/[\s,]+/).map((x) => x.trim()).filter(Boolean))];
    const badIp = allowIps.find((x) => !/^[0-9a-fA-F.:]{2,45}$/.test(x));
    if (badIp) throw new Error(`白名单里「${badIp}」不是 IP 地址；IP 段请写前缀，例如 203.0.113.`);
    v = {
      enabled: m.enabled !== false,
      pagesPerMin: num("pagesPerMin", 10, 1000),
      pagesPerHour: num("pagesPerHour", 50, 20000),
      apiPerMin: num("apiPerMin", 5, 1000),
      apiPerDay: num("apiPerDay", 100, 100000),
      blockTools: m.blockTools !== false,
      banMinutes: num("banMinutes", 5, 1440),
      verifyBots: m.verifyBots !== false,
      challenge: m.challenge !== false,
      challengeAfter: num("challengeAfter", 5, 1000),
      sitesPerDay: num("sitesPerDay", 30, 20000),
      allowIps: allowIps.slice(0, 200),
    };
    await prisma.setting.upsert({ where: { key }, update: { value: v }, create: { key, value: v } });
    reloadShieldSetting();
    return { ok: true };
  } else if (key === "faq") {
    const raw = (value ?? {}) as Record<string, Record<string, unknown>>;
    v = Object.fromEntries(
      FAQ_PAGES.map((p) => [p, Object.fromEntries(LOCALES.map((l) => [l, cleanFaqs(raw[p]?.[l])]).filter(([, list]) => list.length))]),
    );
  } else throw new Error("Unknown setting");
  await prisma.setting.upsert({ where: { key }, update: { value: v }, create: { key, value: v } });
  revalidatePath("/[locale]", "layout");
  return { ok: true };
}

// ---------------------------------------------------------------- translations (all editors)

type TransValue = string | string[] | { q: string; a: string }[];

/** Normalises a localized JSON value: trims, drops empty strings/arrays and unknown locales. */
export function cleanLocalized(v: unknown): Record<string, TransValue> {
  const out: Record<string, TransValue> = {};
  for (const [k, x] of Object.entries((v as Record<string, unknown>) ?? {})) {
    if (!(LOCALES as readonly string[]).includes(k)) continue;
    if (typeof x === "string") {
      if (x.trim()) out[k] = x.trim();
    } else if (Array.isArray(x)) {
      const list = x.every((i) => typeof i === "string" || i == null)
        ? (x as (string | null)[]).map((i) => String(i ?? "").trim()).filter(Boolean)
        : (x as { q?: string; a?: string }[]).map((f) => ({ q: String(f?.q ?? "").trim(), a: String(f?.a ?? "").trim() })).filter((f) => f.q && f.a);
      if (list.length) out[k] = list as TransValue;
    }
  }
  return out;
}

/**
 * Translates a set of fields from one language into others with Claude. `fields` maps a field name to its
 * source value (a string, a list of strings, or a list of {q, a}). Returns { locale: { field: value } };
 * nothing is saved, the editor fills its form and the admin reviews before saving.
 */
export async function translateFields(from: unknown, fields: unknown, targets: unknown, context?: unknown) {
  if (!(await aiEnabled())) throw new Error("未配置 AI 接口（后台 → 站点设置 → AI 接口），无法使用 AI 翻译");
  const src = String(from);
  if (!(LOCALES as readonly string[]).includes(src)) throw new Error("Unknown language");
  const source: Record<string, TransValue> = {};
  for (const [f, v] of Object.entries((fields as Record<string, unknown>) ?? {})) {
    const c = cleanLocalized({ en: v }).en;
    if (c !== undefined) source[f] = c;
  }
  if (!Object.keys(source).length) throw new Error("当前语言还没有内容，先填写再翻译");
  const want = (Array.isArray(targets) ? targets : LOCALES).map(String).filter((l) => l !== src && (LOCALES as readonly string[]).includes(l)) as Locale[];
  if (!want.length) return {};

  const QA = z.object({ q: z.string(), a: z.string() });
  const fieldSchema = (v: TransValue) => (typeof v === "string" ? z.string() : typeof v[0] === "string" ? z.array(z.string()) : z.array(QA));
  const Per = z.object(Object.fromEntries(Object.entries(source).map(([f, v]) => [f, fieldSchema(v)])));
  const batches: Locale[][] = [];
  for (let i = 0; i < want.length; i += 4) batches.push(want.slice(i, i + 4));
  const parts = await Promise.all(
    batches.map((batch) =>
      structured({
        schema: z.object(Object.fromEntries(batch.map((l) => [l, Per]))),
        effort: "low",
        maxTokens: 16000,
        system: [
          "You localise content for opendirs fun, a directory of fun websites. Translate naturally for native readers of each language; keep meaning, tone and Markdown formatting.",
          "Keep product names, brand names, URLs, code, {{tool:slug}} embeds and placeholders in curly braces such as {tools} unchanged. Lists must keep the same number of items in the same order.",
        ].join("\n"),
        prompt:
          `${context ? `Context: ${String(context).slice(0, 200)}\n` : ""}Source language: ${LOCALE_META[src as Locale].english}\n` +
          `Target languages (JSON keys): ${batch.map((l) => `${l} = ${LOCALE_META[l].english}`).join(", ")}\n\nSource fields:\n${JSON.stringify(source, null, 1)}`,
      }),
    ),
  );
  const out: Record<string, Record<string, TransValue>> = {};
  for (const part of parts) for (const [l, vals] of Object.entries(part as Record<string, Record<string, unknown>>)) {
    out[l] = {};
    for (const [f, v] of Object.entries(vals)) {
      const c = cleanLocalized({ en: v }).en;
      if (c !== undefined) out[l][f] = c;
    }
  }
  return out;
}

// ---------------------------------------------------------------- categories & tags

export async function listCategoriesAdmin() {
  return prisma.category.findMany({ orderBy: [{ sort: "asc" }, { id: "asc" }], include: { _count: { select: { tools: true } } } });
}

export async function saveCategory(b: Record<string, unknown>) {
  const slug = String(b.slug || "").trim();
  if (!SLUG.test(slug)) throw new Error("slug 只能包含小写字母、数字和连字符，例如 image");
  const name = clean(b.name);
  if (!name.en && !name.zh) throw new Error("至少填写中文或英文名称");
  const data = { slug, name, description: clean(b.description), icon: String(b.icon || "📁").slice(0, 8), sort: Number(b.sort) || 0 };
  const c = b.id ? await prisma.category.update({ where: { id: Number(b.id) }, data }) : await prisma.category.create({ data });
  revalidatePath("/[locale]", "layout");
  return { id: c.id };
}

export async function deleteCategory(id: number) {
  const n = await prisma.tool.count({ where: { categoryId: id } });
  if (n) throw new Error(`这个分类下还有 ${n} 个网站，请先把它们移到其他分类`);
  await prisma.category.delete({ where: { id } });
  revalidatePath("/[locale]", "layout");
  return { ok: true };
}

export async function listTagsAdmin() {
  return prisma.tag.findMany({ orderBy: { slug: "asc" }, include: { _count: { select: { tools: true } } } });
}

export async function saveTag(b: Record<string, unknown>) {
  const slug = String(b.slug || "").trim();
  if (!SLUG.test(slug)) throw new Error("slug 只能包含小写字母、数字和连字符，例如 copywriting");
  const name = clean(b.name);
  if (!name.en && !name.zh) throw new Error("至少填写中文或英文名称");
  const t = b.id ? await prisma.tag.update({ where: { id: Number(b.id) }, data: { slug, name } }) : await prisma.tag.create({ data: { slug, name } });
  revalidatePath("/[locale]", "layout");
  return { id: t.id };
}

/** Deletes a tag; it is removed from its tools, the tools themselves stay. */
export async function deleteTag(id: number) {
  await prisma.tag.delete({ where: { id } });
  revalidatePath("/[locale]", "layout");
  return { ok: true };
}

/** Dashboard line: which provider and model AI features use right now, or null when AI is off. */
export async function aiStatus() {
  const c = await getAiConfig();
  return c ? { provider: c.provider, model: c.model, source: c.source } : null;
}
