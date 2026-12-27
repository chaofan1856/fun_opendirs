import "server-only";
import { prisma } from "./db";
import type { Locale } from "./site";
import { ts } from "./i18n";

export const SPONSOR_KEY = "site_sponsor";
export const PLACEMENT_KEYS = [SPONSOR_KEY] as const;

/** One sponsor ad as the sponsor bar renders it, already in the visitor language. */
export type SponsorAd = {
  id: number;
  advertiser: string;
  headline: string;
  body: string;
  cta: string;
  imageUrl: string | null;
  weight: number;
  href: string; // tracked click URL
  external: boolean;
};

/**
 * Every active ad for the site-wide sponsor bar in this language. The bar picks one per page view in the browser,
 * weighted by `weight`, so a weight-3 ad is shown three times as often as a weight-1 ad (the page HTML itself is cached).
 */
export async function getSponsorAds(locale: Locale): Promise<SponsorAd[]> {
  return getPlacementAds(SPONSOR_KEY, locale);
}

/**
 * Active ads of one placement in this language. With categoryIds (the page's categories), campaigns limited to another
 * category are left out; campaigns without a category run in every category.
 */
export async function getPlacementAds(key: string, locale: Locale, categoryIds?: number[]): Promise<SponsorAd[]> {
  const now = new Date();
  const rows = await prisma.adCampaign.findMany({
    where: {
      placement: { key },
      status: "ACTIVE",
      startAt: { lte: now },
      endAt: { gt: now },
      // no languages chosen = the whole site
      AND: [
        { OR: [{ locales: { isEmpty: true } }, { locales: { has: locale } }] },
        ...(categoryIds ? [{ OR: [{ categoryId: null }, { categoryId: { in: categoryIds } }] }] : []),
      ],
    },
    orderBy: [{ weight: "desc" }, { id: "asc" }],
    include: { tool: { select: { name: true, logoUrl: true, tagline: true } } },
  });
  return rows.map((c) => ({
    id: c.id,
    advertiser: c.advertiser,
    headline: ts(c.headline, locale) || c.title || c.tool?.name || c.advertiser,
    body: ts(c.body, locale) || c.description || (c.tool ? ts(c.tool.tagline, locale) : ""),
    cta: ts(c.cta, locale),
    imageUrl: c.imageUrl || c.tool?.logoUrl || null,
    weight: Math.max(1, c.weight),
    href: `/api/ads/click/${c.id}?l=${locale}`,
    external: !c.targetUrl.startsWith("/"),
  }));
}

function today() {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export async function recordAdEvent(campaignId: number, kind: "impression" | "click") {
  const field = kind === "click" ? "clicks" : "impressions";
  const day = today();
  await prisma.$transaction([
    prisma.adCampaign.update({ where: { id: campaignId }, data: { [field]: { increment: 1 } } }),
    prisma.adStatDaily.upsert({
      where: { campaignId_day: { campaignId, day } },
      update: { [field]: { increment: 1 } },
      create: { campaignId, day, [field]: 1 },
    }),
  ]);
}
