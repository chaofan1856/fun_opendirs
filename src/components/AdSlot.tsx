import { getPlacement, getPlacementAds, type SlotKey } from "@/lib/ads";
import { getDict } from "@/lib/i18n";
import type { Locale } from "@/lib/site";
import SponsorSlot from "./SponsorSlot";

/** One card ad slot. Renders nothing when the slot is switched off in the admin, or empty with its "advertise here" card off. */
export default async function AdSlot({ slot, locale, categoryIds = [] }: { slot: SlotKey; locale: Locale; categoryIds?: number[] }) {
  const [placement, ads] = await Promise.all([getPlacement(slot), getPlacementAds(slot, locale, categoryIds)]);
  if (!placement?.enabled || (!ads.length && !placement.showEmpty)) return null;
  const d = getDict(locale);
  return <SponsorSlot ads={ads} locale={locale} slot={slot} labels={{ sponsored: d.sponsored, pitch: d.advertiseHereSub, cta: d.advertiseHere, learnMore: d.adCta }} />;
}
