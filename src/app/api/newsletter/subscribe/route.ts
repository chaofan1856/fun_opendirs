import { z } from "zod";
import { bad, clientIp, json, rateLimit } from "@/lib/http";
import { EMAIL_RE, subscribe } from "@/lib/newsletter";

const Body = z.object({
  email: z.string().trim().max(200),
  locale: z.string().max(5).optional(),
  source: z.string().max(20).optional(),
  website: z.string().optional(), // honeypot: real visitors never fill it
});

/** Public sign-up. Returns { status: "PENDING" } when a confirmation email was sent, or { status: "ACTIVE" }. */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return bad("invalid");
  const b = parsed.data;
  if (b.website) return json({ status: "PENDING" });
  if (!EMAIL_RE.test(b.email)) return bad("invalid email");
  if (!rateLimit(`nl:${clientIp(req)}`, 5, 60 * 60_000)) return bad("Too many requests", 429);
  try {
    const status = await subscribe(b.email, b.locale ?? "en", (b.source ?? "site").replace(/[^a-z]/g, "").slice(0, 20) || "site");
    return json({ status });
  } catch (e) {
    console.error("[newsletter] subscribe failed:", (e as Error).message);
    return bad("subscribe failed", 500);
  }
}
