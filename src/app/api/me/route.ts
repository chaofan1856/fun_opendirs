import { z } from "zod";
import { prisma } from "@/lib/db";
import { LimitError, createList, deleteList, moveFavorite, setFavorite, shareList } from "@/lib/favorites";
import { setFollow } from "@/lib/follows";
import { bad, json, rateLimit } from "@/lib/http";
import { getMember } from "@/lib/members";
import { recomputeRating } from "@/lib/reviews";

export const dynamic = "force-dynamic";

const id = z.number().int().positive();
const Body = z.discriminatedUnion("op", [
  z.object({ op: z.literal("save"), id, on: z.boolean() }),
  z.object({ op: z.literal("follow"), id, on: z.boolean() }),
  z.object({ op: z.literal("move"), id, listId: id.nullable() }),
  z.object({ op: z.literal("createList"), name: z.string().trim().min(1).max(40) }),
  z.object({ op: z.literal("deleteList"), id }),
  z.object({ op: z.literal("shareList"), id, on: z.boolean() }),
  z.object({ op: z.literal("deleteReview"), id }),
]);

const noStore = { headers: { "Cache-Control": "private, no-store" } };

/** What the signed-in member saved and follows, so the buttons on (static) pages know their state. */
export async function GET() {
  const m = await getMember();
  if (!m) return bad("sign in", 401);
  const [saved, follows] = await Promise.all([
    prisma.favorite.findMany({ where: { userId: m.id }, select: { toolId: true } }),
    prisma.categoryFollow.findMany({ where: { userId: m.id }, select: { categoryId: true } }),
  ]);
  return json({ save: saved.map((s) => s.toolId), follow: follows.map((f) => f.categoryId) }, noStore);
}

export async function POST(req: Request) {
  const m = await getMember();
  if (!m) return bad("sign in", 401);
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return bad("invalid");
  if (!rateLimit(`me:${m.id}`, 120, 60_000)) return bad("rate", 429);
  const b = p.data;
  try {
    switch (b.op) {
      case "save": await setFavorite(m.id, b.id, b.on); break;
      case "follow": await setFollow(m.id, b.id, b.on); break;
      case "move": await moveFavorite(m.id, b.id, b.listId); break;
      case "createList": await createList(m.id, b.name); break;
      case "deleteList": await deleteList(m.id, b.id); break;
      case "shareList": await shareList(m.id, b.id, b.on); break;
      case "deleteReview": {
        const r = await prisma.review.findFirst({ where: { id: b.id, userId: m.id }, select: { id: true, toolId: true } });
        if (r) {
          await prisma.review.delete({ where: { id: r.id } });
          await recomputeRating(r.toolId);
        }
      }
    }
  } catch (e) {
    if (e instanceof LimitError) return bad("limit", 409);
    throw e;
  }
  return json({ ok: true }, noStore);
}
