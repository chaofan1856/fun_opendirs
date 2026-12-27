"use client";

// The one site-wide ad slot: a "Sponsored by …" bar under the header on every page.
// The server passes every active ad for the visitor language; the browser picks one per page view, weighted by
// `weight`, so ads are shown in proportion to their weights even though the page HTML is cached.
// With no ads booked it shows an "Advertise" house ad that links to the advertise page.
import { useEffect, useRef, useState } from "react";
import type { SponsorAd } from "@/lib/ads";

export type SponsorLabels = { sponsoredBy: string; advertise: string; advertiseHere: string; advertiseHereSub: string; cta: string };

export function pickWeighted(ads: SponsorAd[]) {
  const total = ads.reduce((s, a) => s + a.weight, 0);
  let x = Math.random() * total;
  for (const a of ads) if ((x -= a.weight) < 0) return a;
  return ads[ads.length - 1];
}

/** Counts one impression when at least half of the bar has been on screen. */
export function useImpression(id: number | null) {
  const ref = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || id == null || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          navigator.sendBeacon?.(`/api/ads/impression/${id}`);
          io.disconnect();
        }
      },
      { threshold: 0.5 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [id]);
  return ref;
}

export default function SponsorBar({ ads, locale, labels }: { ads: SponsorAd[]; locale: string; labels: SponsorLabels }) {
  // the server renders the heaviest ad; the browser re-picks by weight before the content fades in
  const [ad, setAd] = useState<SponsorAd | null>(ads[0] ?? null);
  const [ready, setReady] = useState(ads.length <= 1);
  useEffect(() => {
    if (ads.length > 1) setAd(pickWeighted(ads));
    setReady(true);
  }, [ads]);
  const ref = useImpression(ready && ad ? ad.id : null);

  if (!ad) {
    return (
      <aside className="od-sponsor" aria-label={labels.advertise}>
        <div className="wm-container">
          <a className="od-sponsor-line od-sponsor-empty" href={`/${locale}/advertise`} data-ready="true">
            <span className="od-sponsor-label">✦ {labels.advertise}</span>
            <span className="od-sponsor-headline">{labels.advertiseHere}</span>
            <span className="od-sponsor-cta">
              {labels.cta}
              <span className="od-sponsor-arrow" aria-hidden>→</span>
            </span>
          </a>
        </div>
      </aside>
    );
  }

  return (
    <aside className="od-sponsor" aria-label={`${labels.sponsoredBy} ${ad.advertiser}`}>
      <div className="wm-container">
        <a
          ref={ref}
          key={ad.id}
          className="od-sponsor-line"
          href={ad.href}
          rel="sponsored nofollow noopener"
          target={ad.external ? "_blank" : undefined}
          data-ready={ready ? "true" : "false"}
        >
          <span className="od-sponsor-label">
            ✦ {labels.sponsoredBy} <b>{ad.advertiser}</b>
          </span>
          <span className="od-sponsor-headline">{ad.headline}</span>
          <span className="od-sponsor-cta">
            {ad.cta || labels.cta}
            <span className="od-sponsor-arrow" aria-hidden>→</span>
          </span>
        </a>
      </div>
    </aside>
  );
}
