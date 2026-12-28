import { prisma } from "@/lib/db";
import { bad, clientIp, json } from "@/lib/http";
import { funWhere, parseFilters, searchToolIds } from "@/lib/queries";
import { getMember } from "@/lib/members";
import { takeSites } from "@/lib/shield";
import { PAGE_SIZE, abs } from "@/lib/site";

/**
 * Public read-only API (CORS open) so AI agents, plugins and partners can query the catalog.
 * GET /api/v1/sites?q=rain&category=sound&t=10&mood=relax&quiet=1&page=1&limit=50
 * Without an account: the first page, up to 24 sites per request. Signed-in members (session cookie): every page, limit up to 100.
 */
export async function GET(req: Request) {
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const f = parseFilters(sp);
  const full = Boolean(await getMember()); // always, even while listings are open to everyone: this is the easiest way to copy the catalog
  if (!full && (f.page ?? 1) > 1) {
    const res = json({ error: "Free access is limited to the first page. Register a free account to read more.", register: abs("/en/login") }, { status: 401 });
    res.headers.set("Cache-Control", "no-store");
    res.headers.set("Access-Control-Allow-Origin", "*");
    return res;
  }
  const limit = Math.min(full ? 100 : PAGE_SIZE, Math.max(1, Number(sp.limit) || 50));
  const where: Record<string, unknown> = { status: "PUBLISHED", ...funWhere(f) };
  if (sp.category) where.category = { slug: sp.category };
  if (f.q) where.id = { in: await searchToolIds(f.q, 500) };

  const [total, rows] = await Promise.all([
    prisma.tool.count({ where }),
    prisma.tool.findMany({
      where,
      orderBy: [f.sort === "new" ? { publishedAt: "desc" as const } : { views: "desc" as const }, { id: "asc" as const }], // id breaks ties so pages never overlap
      skip: ((f.page ?? 1) - 1) * limit,
      take: limit,
      include: {
        category: { select: { slug: true, name: true } },
        tags: { select: { tag: { select: { slug: true } } } },
      },
    }),
  ]);
  if (!takeSites(clientIp(req), rows.length)) {
    const res = bad("Daily limit reached, please come back tomorrow", 429);
    res.headers.set("Access-Control-Allow-Origin", "*");
    return res;
  }
  const res = json(
    {
      total,
      page: f.page,
      limit,
      data: rows.map((t) => ({
        slug: t.slug,
        name: t.name,
        url: t.url,
        page: { en: abs(`/en/sites/${t.slug}`), zh: abs(`/zh/sites/${t.slug}`) },
        tagline: t.tagline,
        description: t.description,
        category: t.category.slug,
        tags: t.tags.map((x) => x.tag.slug),
        howto: t.howto,
        minutes: t.minutes,
        moods: t.moods,
        sound: t.sound,
        warning: t.warning,
        siteLanguage: t.textLang,
        signup: t.signup,
        lastVerifiedAt: (t.lastVerifiedAt ?? t.updatedAt).toISOString(),
      })),
    },
    { cache: 600 },
  );
  res.headers.set("Access-Control-Allow-Origin", "*");
  res.headers.append("Vary", "Cookie"); // members and visitors get different answers
  return res;
}
