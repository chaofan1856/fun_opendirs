import { z } from "zod";
import { bad, clientIp, json, rateLimit } from "@/lib/http";
import { MemberError, normalizeEmail, setSessionCookies, verifyCode } from "@/lib/members";

const Body = z.object({ email: z.string().max(200), code: z.string().regex(/^\d{6}$/), locale: z.string().max(5).optional() });

/** Checks the emailed code; the first success creates the account. Errors: code, rate, blocked. */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  const email = parsed.success ? normalizeEmail(parsed.data.email) : null;
  if (!parsed.success || !email) return bad("code");
  if (!rateLimit(`verify:${clientIp(req)}`, 30, 15 * 60_000)) return bad("rate", 429);
  try {
    await setSessionCookies(await verifyCode(email, parsed.data.code, parsed.data.locale ?? "en"));
    return json({ ok: true });
  } catch (e) {
    if (e instanceof MemberError) return bad(e.code, e.code === "blocked" ? 403 : 400);
    throw e;
  }
}
