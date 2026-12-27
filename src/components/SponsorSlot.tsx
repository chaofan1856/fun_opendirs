"use client";

// A sponsored card on website lists, website pages and themed lists (see AdSlot for where it is placed).
// Same rules as the sponsor bar: the server passes every active ad for this page's language and category,
// the browser picks one per view by weight, and an impression is counted once half the card is on screen.
// With nothing booked it shows a small "your tool here" card that links to the advertise page.
import { useEffect, useState } from "react";
import type { SponsorAd } from "@/lib/ads";
import { pickWeighted, useImpression } from "./SponsorBar";

export type SlotLabels = { sponsored: string; pitch: string; cta: string; learnMore: string };

export default function SponsorSlot({ ads, locale, slot, labels }: { ads: SponsorAd[]; locale: string; slot: string; labels: SlotLabels }) {
  const [ad, setAd] = useState<SponsorAd | null>(ads[0] ?? null);
  const [ready, setReady] = useState(ads.length <= 1);
  useEffect(() => {
    if (ads.length > 1) setAd(pickWeighted(ads));
    setReady(true);
  }, [ads]);
  const ref = useImpression(ready && ad ? ad.id : null);

  if (!ad) {
    return (
      <a className="od-slot od-slot-empty" href={`/${locale}/advertise#${slot}`}>
        <span className="od-slot-badge">✦ {labels.sponsored}</span>
        <span className="od-slot-text">{labels.pitch}</span>
        <span className="od-slot-cta">{labels.cta} →</span>
      </a>
    );
  }
  return (
    <a
      ref={ref}
      key={ad.id}
      className="od-slot"
      href={ad.href}
      rel="sponsored nofollow noopener"
      target={ad.external ? "_blank" : undefined}
      data-ready={ready ? "true" : "false"}
    >
      {ad.imageUrl ? <img className="od-slot-logo" src={ad.imageUrl} alt="" width={44} height={44} loading="lazy" /> : null}
      <span className="od-slot-main">
        <span className="od-slot-badge">✦ {labels.sponsored} · {ad.advertiser}</span>
        <span className="od-slot-title">{ad.headline}</span>
        {ad.body ? <span className="od-slot-body">{ad.body}</span> : null}
      </span>
      <span className="od-slot-cta">{ad.cta || labels.learnMore} →</span>
    </a>
  );
}
