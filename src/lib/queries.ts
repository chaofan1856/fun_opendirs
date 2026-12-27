import "server-only";
import { Prisma } from "@prisma/client";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import { prisma } from "./db";
import { isMinutes, isMood, type Minutes, type Mood } from "./fun";
import { PAGE_SIZE } from "./site";

export const toolCardSelect = {
  id: true,
  slug: true,
  name: true,
  url: true,
  logoUrl: true,
  tagline: true,
  imageUrl: true,
  minutes: true,
  moods: true,
  sound: true,
  warning: true,
  textLang: true,
  featured: true,
  verified: true,
  views: true,
  publishedAt: true,
  category: { select: { slug: true, name: true, icon: true, hue: true } },
} satisfies Prisma.ToolSelect;

export type ToolCardData = Prisma.ToolGetPayload<{ select: typeof toolCardSelect }>;

/** Plain-JSON version for passing into client components (Date is not serializable). */
export type ToolCardDTO = Omit<ToolCardData, "publishedAt"> & { publishedAt: string | null };
export function toCard(t: ToolCardData): ToolCardDTO {
  return { ...t, publishedAt: t.publishedAt?.toISOString() ?? null };
}

const PUBLISHED = { status: "PUBLISHED" } as const;

/**
 * Catalog-wide numbers (category/country/tag counts, listing pages) are shared by every page and cost a scan of the
 * tools table, so they are cached for a few minutes across requests. Admin changes refresh them (revalidateTag).
 */
export const CATALOG_TAG = "catalog";
const CATALOG_TTL = 300;
function catalogCache<A extends unknown[], R>(fn: (...args: A) => Promise<R>, key: string) {
  return unstable_cache(fn, [key], { revalidate: CATALOG_TTL, tags: [CATALOG_TAG] });
}

/** Popularity of site `t` as a SQL expression: views and outbound clicks (log-scaled so bot spikes do not dominate) plus the editorial pick. */
export const POPULARITY = Prisma.sql`(0.5 * ln(1 + t.views) + ln(1 + t.clicks) + CASE WHEN t.featured THEN 2 ELSE 0 END)`;

/** Tags shared with tool `toolId`, capped at 3 so a tool that copies every tag does not outrank the well-known ones. */
const sharedTags = (toolId: number) =>
  Prisma.sql`LEAST(3, (SELECT count(*) FROM "ToolOnTag" a JOIN "ToolOnTag" b ON a."tagId" = b."tagId" WHERE a."toolId" = t.id AND b."toolId" = ${toolId}))`;

export const getCategories = cache(
  catalogCache(async () => {
    const cats = await prisma.category.findMany({ orderBy: { sort: "asc" }, select: { id: true, slug: true, icon: true, hue: true, sort: true, name: true, description: true } });
    const counts = await prisma.tool.groupBy({ by: ["categoryId"], where: PUBLISHED, _count: true });
    const map = new Map(counts.map((c) => [c.categoryId, c._count]));
    return cats.map((c) => ({ ...c, count: map.get(c.id) ?? 0 }));
  }, "categories"),
);

export const getStats = cache(
  catalogCache(async () => {
    const [tools, cats] = await Promise.all([prisma.tool.count({ where: PUBLISHED }), prisma.category.count()]);
    return { tools, cats };
  }, "stats"),
);

export async function getLatest(take = 12) {
  return (await prisma.tool.findMany({ where: PUBLISHED, orderBy: [{ publishedAt: "desc" }, { id: "desc" }], take, select: toolCardSelect })).map(toCard);
}
export async function getFeatured(take = 8) {
  return (
    await prisma.tool.findMany({ where: { ...PUBLISHED, featured: true }, orderBy: { id: "asc" }, take, select: toolCardSelect })
  ).map(toCard);
}

export type ToolFilters = {
  category?: string;
  tag?: string;
  q?: string;
  minutes?: Minutes;
  mood?: Mood;
  quiet?: boolean;
  easy?: boolean; // nothing to read, or several languages
  sort?: "popular" | "new" | "name";
  page?: number;
};

export function parseFilters(sp: Record<string, string | string[] | undefined>): ToolFilters {
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k]![0] : (sp[k] as string | undefined));
  const minutes = Number(one("t"));
  const mood = one("mood");
  const sort = one("sort");
  return {
    q: one("q")?.slice(0, 80),
    minutes: isMinutes(minutes) ? minutes : undefined,
    mood: isMood(mood) ? mood : undefined,
    quiet: one("quiet") === "1" || undefined,
    easy: one("easy") === "1" || undefined,
    sort: sort === "new" || sort === "name" ? sort : "popular",
    page: Math.max(1, Math.min(500, Number(one("page")) || 1)),
  };
}

/** True when a listing URL carries filters, so the page should be noindex + canonical to the clean URL. */
export function hasFacetFilters(f: ToolFilters) {
  return Boolean(f.minutes || f.mood || f.quiet || f.easy || (f.sort && f.sort !== "popular"));
}

/** The time / mood / sound / language part of a filter, shared by listings and the random picker. */
export function funWhere(f: Pick<ToolFilters, "minutes" | "mood" | "quiet" | "easy">): Prisma.ToolWhereInput {
  return {
    ...(f.minutes ? { minutes: f.minutes } : {}),
    ...(f.mood ? { moods: { has: f.mood } } : {}),
    ...(f.quiet ? { sound: false } : {}),
    ...(f.easy ? { textLang: { in: ["none", "multi"] } } : {}),
  };
}

/** One random published site matching the filter (not one of `skip` unless nothing else is left) and how many match. */
export async function randomSite(f: Pick<ToolFilters, "minutes" | "mood" | "quiet" | "easy">, skip: number[] = []) {
  const where: Prisma.ToolWhereInput = { ...PUBLISHED, ...funWhere(f) };
  const ids = (await prisma.tool.findMany({ where, select: { id: true } })).map((r) => r.id);
  if (!ids.length) return { count: 0, site: null };
  const seen = new Set(skip);
  const fresh = ids.filter((id) => !seen.has(id));
  const pool = fresh.length ? fresh : ids.length > 1 ? ids.filter((id) => id !== skip[skip.length - 1]) : ids;
  const id = pool[Math.floor(Math.random() * pool.length)];
  const row = await prisma.tool.findUnique({ where: { id }, select: toolCardSelect });
  return { count: ids.length, site: row ? toCard(row) : null };
}

/** A listing page; plain browsing (no search text) is cached, searches always run fresh. */
export async function listTools(f: ToolFilters) {
  return f.q ? listToolsUncached(f) : listToolsCached(JSON.stringify(f));
}
const listToolsCached = catalogCache(async (key: string) => listToolsUncached(JSON.parse(key) as ToolFilters), "listTools");

async function listToolsUncached(f: ToolFilters) {
  const where: Prisma.ToolWhereInput = { ...PUBLISHED };
  if (f.category) where.category = { slug: f.category };
  if (f.tag) where.tags = { some: { tag: { slug: f.tag } } };
  Object.assign(where, funWhere(f));

  const page = f.page ?? 1;

  if (f.q) {
    const ranked = await searchToolIds(f.q, 400);
    where.id = { in: ranked };
    if (f.sort === "popular") {
      // default sort for a search is relevance: keep the order the search query returned
      const allowed = new Set((await prisma.tool.findMany({ where, select: { id: true } })).map((r) => r.id));
      const ids = ranked.filter((id) => allowed.has(id));
      const pageIds = ids.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
      const rows = await prisma.tool.findMany({ where: { id: { in: pageIds } }, select: toolCardSelect });
      const items = pageIds.map((id) => rows.find((r) => r.id === id)!).map(toCard);
      return { total: ids.length, items, page, pages: Math.max(1, Math.ceil(ids.length / PAGE_SIZE)) };
    }
  }

  const orderBy: Prisma.ToolOrderByWithRelationInput[] =
    f.sort === "new" ? [{ publishedAt: "desc" }, { id: "desc" }] : f.sort === "name" ? [{ name: "asc" }, { id: "asc" }] : [{ views: "desc" }, { id: "asc" }];
  const [total, rows] = await Promise.all([
    prisma.tool.count({ where }),
    prisma.tool.findMany({ where, orderBy, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE, select: toolCardSelect }),
  ]);
  return { total, items: rows.map(toCard), page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

/** With this many hits by name, tag, tagline or category, the long descriptions are not searched as well. */
const ENOUGH_HITS = 48;

/**
 * Relevance search over name, tags, tagline, category and description in every locale.
 * Name hits rank first, then tag, tagline, category, description; popularity breaks ties.
 * The descriptions (13 languages per tool) are by far the slowest part to read, and a match there ranks last anyway,
 * so they are only searched when the other fields find little.
 * ILIKE works for Chinese without a segmenter; pg_trgm would not help with two-character words.
 */
export async function searchToolIds(q: string, limit = 50): Promise<number[]> {
  const terms = q
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 5)
    .map((s) => `%${s.replace(/[%_\\]/g, (m) => "\\" + m)}%`);
  if (!terms.length) return [];
  const short = await searchBy(q.trim(), terms, limit, false);
  return short.length >= Math.min(limit, ENOUGH_HITS) ? short : searchBy(q.trim(), terms, limit, true);
}

/**
 * Case-insensitive "contains". Under the server's language setting (en_US.utf8) ILIKE converts every text to lower
 * case first, which takes most of the search time; the "C" rules skip that but only fold A-Z, so words with other
 * letters (Cyrillic, accents) are looked for in each usual spelling.
 */
function contains(column: Prisma.Sql, pattern: string) {
  // the pattern is %word%: the first letter is at index 1 (after an escaping backslash there is no letter to change)
  const lower = pattern.toLowerCase();
  const spellings = /^[\x00-\x7f]*$/.test(pattern) ? [pattern] : [...new Set([pattern, lower, pattern.toUpperCase(), "%" + lower.charAt(1).toUpperCase() + lower.slice(2)])];
  return Prisma.sql`(${Prisma.join(spellings.map((p) => Prisma.sql`${column} COLLATE "C" ILIKE ${p}`), " OR ")})`;
}

async function searchBy(exact: string, terms: string[], limit: number, descriptions: boolean): Promise<number[]> {
  // points per term by where it matched; computed once per tool (MATERIALIZED), then filtered and sorted
  const points = terms.map(
    (p, i) => Prisma.sql`(CASE WHEN ${contains(Prisma.sql`t.name`, p)} THEN 10 ELSE 0 END
      + CASE WHEN t.id IN (SELECT tt."toolId" FROM "ToolOnTag" tt JOIN "Tag" g ON g.id = tt."tagId" WHERE ${contains(Prisma.sql`g.name::text`, p)} OR ${contains(Prisma.sql`g.slug`, p)}) THEN 6 ELSE 0 END
      + CASE WHEN ${contains(Prisma.sql`t.tagline::text`, p)} THEN 4 ELSE 0 END
      + CASE WHEN ${contains(Prisma.sql`c.name::text`, p)} THEN 3 ELSE 0 END
      ${descriptions ? Prisma.sql`+ CASE WHEN ${contains(Prisma.sql`t.description::text`, p)} THEN 1 ELSE 0 END` : Prisma.empty}) AS ${Prisma.raw(`p${i}`)}`,
  );
  const cols = terms.map((_, i) => Prisma.raw(`m.p${i}`));
  const rows = await prisma.$queryRaw<{ id: number }[]>`
    WITH m AS MATERIALIZED (
      SELECT t.id, ${Prisma.join(points)} FROM "Tool" t JOIN "Category" c ON c.id = t."categoryId" WHERE t.status = 'PUBLISHED'
    )
    SELECT t.id FROM m JOIN "Tool" t ON t.id = m.id
    WHERE ${Prisma.join(cols.map((c) => Prisma.sql`${c} > 0`), " AND ")}
    ORDER BY (lower(t.name) = lower(${exact})) DESC, (${Prisma.join(cols, " + ")}) DESC, ${POPULARITY} DESC, t.id ASC
    LIMIT ${limit}`;
  return rows.map((r) => r.id);
}

export const getToolBySlug = cache(async (slug: string) => {
  return prisma.tool.findUnique({
    where: { slug },
    include: {
      category: true,
      tags: { include: { tag: true } },
      reviews: { where: { status: "APPROVED" }, orderBy: { createdAt: "desc" }, take: 20 },
    },
  });
});
export type ToolFull = NonNullable<Awaited<ReturnType<typeof getToolBySlug>>>;

/** Current slug for an old tool URL (renamed slug or merged duplicate), or null. */
export const getToolRedirect = cache(async (slug: string) => {
  const r = await prisma.toolRedirect.findUnique({ where: { fromSlug: slug }, select: { tool: { select: { slug: true, status: true } } } });
  return r && r.tool.slug !== slug && r.tool.status !== "DRAFT" && r.tool.status !== "REJECTED" ? r.tool.slug : null;
});

/** Similar sites: same category first, then tools sharing a tag, ranked by shared tags plus popularity. */
export async function getSimilar(toolId: number, categoryId: number, take = 6) {
  const rows = await prisma.$queryRaw<{ id: number }[]>`
    SELECT t.id FROM "Tool" t
    WHERE t.status = 'PUBLISHED' AND t.id <> ${toolId}
    ORDER BY (t."categoryId" = ${categoryId}) DESC, (${sharedTags(toolId)} > 0) DESC,
      (4 * ${sharedTags(toolId)} + ${POPULARITY}) DESC, t.id ASC
    LIMIT ${take}`;
  const ids = rows.map((r) => r.id);
  const tools = await prisma.tool.findMany({ where: { id: { in: ids } }, select: toolCardSelect });
  return ids.map((id) => tools.find((t) => t.id === id)!).filter(Boolean).map(toCard);
}

/** The most popular published tools of one category (POPULARITY order). */
export async function topToolsInCategory(categoryId: number, take: number) {
  return prisma.$queryRaw<{ slug: string; name: string }[]>`
    SELECT t.slug, t.name FROM "Tool" t WHERE t.status = 'PUBLISHED' AND t."categoryId" = ${categoryId}
    ORDER BY ${POPULARITY} DESC, t.id ASC LIMIT ${take}`;
}

export const getTagWithCount = cache(
  catalogCache(async (slug: string) => {
    const tag = await prisma.tag.findUnique({ where: { slug } });
    if (!tag) return null;
    const count = await prisma.tool.count({ where: { ...PUBLISHED, tags: { some: { tagId: tag.id } } } });
    return { ...tag, count };
  }, "tagWithCount"),
);

export const getTopTags = catalogCache(async (take: number = 30) => {
  const rows = await prisma.toolOnTag.groupBy({
    by: ["tagId"],
    where: { tool: PUBLISHED },
    _count: { tagId: true },
    orderBy: { _count: { tagId: "desc" } },
    take,
  });
  const tags = await prisma.tag.findMany({ where: { id: { in: rows.map((r) => r.tagId) } } });
  return rows.map((r) => ({ ...tags.find((t) => t.id === r.tagId)!, count: r._count.tagId }));
}, "topTags");
