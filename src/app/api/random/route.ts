import { bad, clientIp, json, rateLimit } from "@/lib/http";
import { takeSites } from "@/lib/shield";
import { parseFilters, randomSite } from "@/lib/queries";

/**
 * One random site for the picker on the home page and the /roam page.
 * GET /api/random?t=10&mood=relax&quiet=1&skip=3,17 -> { count, site }. `skip` lists sites already shown.
 */
export async function GET(req: Request) {
  if (!rateLimit(`rnd:${clientIp(req)}`, 90, 60_000)) return bad("Too many requests", 429);
  if (!takeSites(clientIp(req), 1)) return bad("Too many requests", 429);
  const sp = new URL(req.url).searchParams;
  const skip = (sp.get("skip") ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(-200);
  const res = json(await randomSite(parseFilters(Object.fromEntries(sp)), skip));
  res.headers.set("Cache-Control", "no-store");
  return res;
}
