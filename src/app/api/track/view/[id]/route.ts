import { prisma } from "@/lib/db";
import { clientIp, isBot, rateLimit } from "@/lib/http";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || isBot(req) || !rateLimit(`v:${clientIp(req)}:${id}`, 1, 30 * 60_000)) return new Response(null, { status: 204 });
  await prisma.tool.update({ where: { id }, data: { views: { increment: 1 } } }).catch(() => {});
  return new Response(null, { status: 204 });
}
