import { prisma } from "./db";

/**
 * The image optimizer (/_next/image) would fetch, convert and cache any https image anyone asks for. Only the
 * tool logo URLs stored in the database are real, so src/proxy.ts refuses the rest. The list is kept in memory
 * and reloaded every 10 minutes, or at most once a minute when an unknown URL shows up (a newly added tool).
 */
let known = new Set<string>();
let loadedAt = 0;
let loading: Promise<void> | null = null;

async function load() {
  const rows = await prisma.tool.findMany({ where: { OR: [{ logoUrl: { startsWith: "https://" } }, { imageUrl: { startsWith: "https://" } }] }, select: { logoUrl: true, imageUrl: true } });
  known = new Set(rows.flatMap((r) => [r.logoUrl, r.imageUrl]).filter((u): u is string => Boolean(u)));
  loadedAt = Date.now();
}

export async function isKnownLogo(url: string): Promise<boolean> {
  const age = Date.now() - loadedAt;
  if (age > 600_000 || (!known.has(url) && age > 60_000)) {
    loading ??= load().finally(() => (loading = null));
    await loading.catch(() => {});
  }
  // never loaded (database unreachable): serve logos rather than breaking every card
  return loadedAt === 0 || known.has(url);
}
