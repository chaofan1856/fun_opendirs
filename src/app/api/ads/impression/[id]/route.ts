import { recordAdEvent } from "@/lib/ads";
import { clientIp, isBot, rateLimit } from "@/lib/http";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (Number.isInteger(id) && !isBot(req) && rateLimit(`ai:${clientIp(req)}:${id}`, 20, 60 * 60_000)) {
    await recordAdEvent(id, "impression").catch(() => {});
  }
  return new Response(null, { status: 204 });
}
