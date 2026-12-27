import { z } from "zod";
import { prisma } from "@/lib/db";
import { getMember } from "@/lib/members";
import { recomputeRating } from "@/lib/reviews";
import { bad, clientIp, json, rateLimit } from "@/lib/http";

const Body = z.object({
  toolId: z.number().int(),
  rating: z.number().int().min(1).max(5),
  authorName: z.string().trim().min(1).max(40),
  content: z.string().trim().min(10).max(2000),
  website: z.string().optional(), // honeypot
});

/** Reviews are stored as PENDING and only count toward the rating after an admin approves them. */
export async function POST(req: Request) {
  if (!rateLimit(`r:${clientIp(req)}`, 5, 60 * 60_000)) return bad("Too many requests", 429);
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return bad("Invalid input");
  const { website, ...data } = p.data;
  if (website) return json({ ok: true }); // silently drop bots
  const tool = await prisma.tool.findUnique({ where: { id: data.toolId }, select: { status: true } });
  if (!tool || tool.status !== "PUBLISHED") return bad("Tool not found", 404);
  const row = { ...data, locale: req.headers.get("accept-language")?.startsWith("zh") ? "zh" : "en" };
  const member = await getMember();
  if (member) {
    // one review per member and tool: writing again replaces it, and it is moderated again
    await prisma.review.upsert({
      where: { userId_toolId: { userId: member.id, toolId: data.toolId } },
      update: { ...row, status: "PENDING", createdAt: new Date() },
      create: { ...row, userId: member.id },
    });
    await recomputeRating(data.toolId);
  } else await prisma.review.create({ data: row });
  return json({ ok: true });
}
