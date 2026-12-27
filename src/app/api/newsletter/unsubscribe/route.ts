import { bad, json } from "@/lib/http";
import { stopFollowing } from "@/lib/follows";
import { unsubscribe } from "@/lib/newsletter";

/**
 * One-click unsubscribe: mail apps (Gmail, Yahoo, Apple Mail) POST here from the List-Unsubscribe header (RFC 8058),
 * and the unsubscribe page posts here when the visitor clicks the button.
 */
export async function POST(req: Request) {
  const token = new URL(req.url).searchParams.get("token") || "";
  if (!token || !((await unsubscribe(token)) || (await stopFollowing(token)))) return bad("invalid token", 404);
  return json({ ok: true });
}
