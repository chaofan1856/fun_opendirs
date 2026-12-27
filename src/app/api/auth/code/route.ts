import { z } from "zod";
import { bad, clientIp, json, rateLimit } from "@/lib/http";
import { MemberError, normalizeEmail, sendCode } from "@/lib/members";

const Body = z.object({
  email: z.string().max(200),
  locale: z.string().max(5).optional(),
  website: z.string().optional(), // honeypot: real visitors never fill it
});

/** Emails a sign-in code. Errors are codes the form translates: email, rate, wait, mail. */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return bad("email");
  const { locale = "en", website } = parsed.data;
  if (website) return json({ ok: true });
  const email = normalizeEmail(parsed.data.email);
  if (!email) return bad("email");
  const hour = 60 * 60_000;
  if (!rateLimit(`code:ip:${clientIp(req)}`, 10, hour) || !rateLimit(`code:to:${email}`, 5, hour)) return bad("rate", 429);
  try {
    await sendCode(email, locale);
    return json({ ok: true });
  } catch (e) {
    if (e instanceof MemberError) return bad(e.code, e.code === "wait" ? 429 : 503);
    throw e;
  }
}
