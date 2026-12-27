import { Flex } from "antd";
import { getSponsorAds, SPONSOR_KEY } from "@/lib/ads";
import { prisma } from "@/lib/db";
import { fmt, getDict, ts } from "@/lib/i18n";
import { getStats } from "@/lib/queries";
import { buildMetadata } from "@/lib/seo";
import Link from "next/link";
import ContactCards from "@/components/ContactCards";
import { getSetting } from "@/lib/settings";
import { LOCALES, SITE_NAME, type Locale } from "@/lib/site";

export const revalidate = 3600;
type P = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: P) {
  const { locale } = await params;
  const d = getDict(locale);
  return buildMetadata({ locale, path: "/advertise", title: d.advTitle, description: d.advertiseHereSub });
}

export default async function AdvertisePage({ params }: P) {
  const { locale } = await params;
  const d = getDict(locale);
  const [placements, stats, contact, ads] = await Promise.all([prisma.adPlacement.findMany({ orderBy: { id: "asc" } }), getStats(), getSetting("contact"), getSponsorAds(locale)]);
  const preview = ads[0];
  return (
    <div className="wm-container" style={{ paddingTop: 32 }}>
      <h1 className="wm-h1">{d.advTitle}</h1>
      <p className="wm-muted" style={{ fontSize: 16, maxWidth: 840, lineHeight: 1.7 }}>{fmt(d.advIntro, { tools: stats.tools, langs: LOCALES.length })}</p>
      {placements.map((p) => (
        <div key={p.key} id={p.key} className="wm-panel wm-reveal" style={{ marginTop: 24 }}>
          <Flex justify="space-between" align="baseline" wrap gap={8}>
            <h2 style={{ margin: 0 }}>{d.placementNames[p.key] ?? p.name}</h2>
            <span style={{ fontSize: 20, fontWeight: 800 }} className="od-grad-text">{ts(p.priceNote, locale)}</span>
          </Flex>
          <p className="wm-muted">{d.placementDescs[p.key] ?? ""}</p>
          {/* what the slot looks like: the sponsor bar with the ad in rotation */}
          {p.key !== SPONSOR_KEY ? (
            <div className="od-sponsor-preview" aria-hidden>
              <span className="od-slot" style={{ margin: 0, textAlign: "start", pointerEvents: "none" }}>
                <img className="od-slot-logo" src="/icon.svg" alt="" width={44} height={44} />
                <span className="od-slot-main">
                  <span className="od-slot-badge">✦ {d.sponsored} · {SITE_NAME}</span>
                  <span className="od-slot-title">{d.advertiseHere}</span>
                  <span className="od-slot-body">{d.placementDescs[p.key] ?? ""}</span>
                </span>
                <span className="od-slot-cta">{d.adCta} →</span>
              </span>
            </div>
          ) : (
          <div className="od-sponsor-preview" aria-hidden>
            <span className="od-sponsor-line" data-ready="true">
              <span className="od-sponsor-label">
                ✦ {d.sponsoredBy} <b>{preview?.advertiser ?? SITE_NAME}</b>
              </span>
              <span className="od-sponsor-headline">{preview?.headline ?? d.advertiseHere}</span>
              <span className="od-sponsor-cta">
                {preview?.cta || d.adCta}
                <span className="od-sponsor-arrow">→</span>
              </span>
            </span>
          </div>
          )}
        </div>
      ))}
      <div className="wm-panel" style={{ marginTop: 20 }} id="contact">
        <h2>{d.contactTitle}</h2>
        <p className="wm-muted" style={{ marginTop: 0 }}>{d.advHowContact}</p>
        <ContactCards contact={contact} locale={locale} />
        <Link href={`/${locale}/submit/ad`} className="wm-grad-btn od-btn" style={{ marginTop: 18 }}>{d.submitAd} →</Link>
      </div>
    </div>
  );
}
