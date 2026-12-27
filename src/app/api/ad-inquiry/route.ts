import { z } from "zod";
import { prisma } from "@/lib/db";
import { bad, clientIp, json, rateLimit } from "@/lib/http";
import { isLocale } from "@/lib/site";

const Body = z.object({
  company: z.string().trim().min(1).max(120),
  url: z.string().trim().max(500).refine((u) => /^https?:\/\/[^\s.]+\.[^\s]+$/i.test(u) || /^[^\s/]+\.[^\s]+$/.test(u), "Invalid URL"),
  placementKey: z.string().trim().max(40).optional().nullable(),
  budget: z.string().trim().max(300).optional(),
  email: z.string().trim().email().max(200).optional().or(z.literal("")),
  telegram: z.string().trim().max(100).optional(),
  note: z.string().trim().max(1000).optional(),
  locale: z.string().optional(),
  website: z.string().optional(), // honeypot
});

/** Public "Submit an ad" form. Saved for the ad team (Admin → 广告申请). */
export async function POST(req: Request) {
  if (!rateLimit(`adq:${clientIp(req)}`, 5, 60 * 60_000)) return bad("Too many requests, try again later", 429);
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return bad("Invalid input");
  const d = p.data;
  if (d.website) return json({ ok: true });
  if (!d.email && !d.telegram) return bad("Please leave an email or Telegram");
  const placement = d.placementKey ? await prisma.adPlacement.findUnique({ where: { key: d.placementKey }, select: { key: true } }) : null;
  const url = /^https?:\/\//i.test(d.url) ? d.url : `https://${d.url}`;
  await prisma.adInquiry.create({
    data: {
      company: d.company,
      url,
      placementKey: placement?.key ?? null,
      budget: d.budget || null,
      email: d.email || null,
      telegram: d.telegram ? d.telegram.replace(/^https?:\/\/t\.me\//i, "@").replace(/^([^@])/, "@$1") : null,
      note: d.note || null,
      locale: d.locale && isLocale(d.locale) ? d.locale : "en",
    },
  });
  return json({ ok: true });
}
