import { NextResponse } from "next/server";
import { recordAdEvent } from "@/lib/ads";
import { prisma } from "@/lib/db";
import { clientIp, isBot, rateLimit } from "@/lib/http";
import { SITE_URL, isLocale } from "@/lib/site";

/** Counts the click, then 302s to the advertiser. The link itself carries rel="sponsored nofollow". */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const c = Number.isInteger(id) ? await prisma.adCampaign.findUnique({ where: { id }, select: { targetUrl: true } }) : null;
  if (!c) return NextResponse.redirect(SITE_URL, 302);
  if (!isBot(req) && rateLimit(`ac:${clientIp(req)}:${id}`, 5, 60 * 60_000)) await recordAdEvent(id, "click").catch(() => {});
  // a site path such as /advertise opens in the visitor language (?l=zh -> /zh/advertise)
  let target = c.targetUrl;
  if (target.startsWith("/")) {
    const l = new URL(req.url).searchParams.get("l");
    target = `${SITE_URL}/${isLocale(l) ? l : "en"}${target}`;
  }
  const res = NextResponse.redirect(target, 302);
  res.headers.set("X-Robots-Tag", "noindex, nofollow");
  return res;
}
