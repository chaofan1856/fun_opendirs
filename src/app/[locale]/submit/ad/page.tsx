import { Col, Row } from "antd";
import Link from "next/link";
import AdInquiryForm from "@/components/AdInquiryForm";
import ContactCards from "@/components/ContactCards";
import SubmitSwitch from "@/components/SubmitSwitch";
import { prisma } from "@/lib/db";
import { getDict, ts } from "@/lib/i18n";
import { buildMetadata } from "@/lib/seo";
import { getSetting } from "@/lib/settings";
import type { Locale } from "@/lib/site";

export const revalidate = 600;
type P = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: P) {
  const { locale } = await params;
  const d = getDict(locale);
  return buildMetadata({ locale, path: "/submit/ad", title: d.adFormTitle, description: d.adFormSub });
}

export default async function SubmitAdPage({ params }: P) {
  const { locale } = await params;
  const d = getDict(locale);
  const [placements, contact] = await Promise.all([prisma.adPlacement.findMany({ orderBy: { id: "asc" } }), getSetting("contact")]);
  const items = placements.map((p) => ({ key: p.key, name: d.placementNames[p.key] ?? p.name, price: ts(p.priceNote, locale) }));
  return (
    <div className="wm-container" style={{ paddingTop: 24 }}>
      <SubmitSwitch locale={locale} active="ad" />
      <Row gutter={[{ xs: 0, md: 32 }, 24]}>
        <Col xs={24} md={14}>
          <h1 className="wm-h1">{d.adFormTitle}</h1>
          <p className="wm-muted" style={{ fontSize: 16, lineHeight: 1.7 }}>{d.adFormSub}</p>
          <div className="wm-panel">
            <AdInquiryForm
              locale={locale}
              placements={items}
              labels={{
                product: d.adFormProduct, url: d.adFormUrl, placement: d.adFormPlacement, unsure: d.adFormPlacementUnsure, budget: d.adFormBudget,
                email: d.adFormEmail, telegram: d.adFormTelegram, contactHint: d.adFormContactHint, note: d.adFormNote, send: d.send, done: d.adFormDone,
              }}
            />
          </div>
        </Col>
        <Col xs={24} md={10}>
          <div className="wm-panel od-direct">
            <h2>{d.contactDirect}</h2>
            <p className="wm-muted" style={{ marginTop: 0 }}>{d.contactDirectSub}</p>
            <ContactCards contact={contact} locale={locale} />
          </div>
          <div className="wm-panel">
            <h2>{d.advertise}</h2>
            <ul className="od-placement-list">
              {items.map((p) => (
                <li key={p.key}>
                  <span>{p.name}</span>
                  {p.price && <b className="od-grad-text">{p.price}</b>}
                </li>
              ))}
            </ul>
            <Link className="wm-link" href={`/${locale}/advertise`}>{d.viewPlacements} →</Link>
          </div>
        </Col>
      </Row>
    </div>
  );
}
