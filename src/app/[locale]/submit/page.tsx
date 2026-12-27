import { Col, Row } from "antd";
import SubmitForm from "@/components/SubmitForm";
import SubmitSwitch from "@/components/SubmitSwitch";
import { fmt, getDict } from "@/lib/i18n";
import { fastTrackOffer, getSetting } from "@/lib/settings";
import { buildMetadata } from "@/lib/seo";
import type { Locale } from "@/lib/site";

type P = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: P) {
  const { locale } = await params;
  const d = getDict(locale);
  return buildMetadata({ locale, path: "/submit", title: d.submitTitle, description: d.submitSub });
}

export default async function SubmitPage({ params }: P) {
  const { locale } = await params;
  const d = getDict(locale);
  const offer = fastTrackOffer(await getSetting("monetization"));
  const fast = offer
    ? { price: offer.price, title: d.planTitle, free: d.planFree, freeSub: d.planFreeSub, fast: fmt(d.planFast, { price: offer.price }), fastSub: d.planFastSub, pay: fmt(d.planPay, { price: offer.price }), done: d.planFastDone }
    : undefined;
  return (
    <div className="wm-container" style={{ paddingTop: 24 }}>
      <SubmitSwitch locale={locale} active="tool" />
      <Row gutter={[{ xs: 0, md: 32 }, 24]}>
        <Col xs={24} md={14}>
          <h1 className="wm-h1">{d.submitTitle}</h1>
          <p className="wm-muted" style={{ fontSize: 16 }}>{d.submitSub}</p>
          <div className="wm-panel">
            <SubmitForm labels={{ url: d.submitUrl, email: d.submitEmail, note: d.submitNote, send: d.send, done: d.submitDone }} fast={fast} />
          </div>
        </Col>
        <Col xs={24} md={10}>
          <div className="wm-panel">
            <h2>{d.submitStepsTitle}</h2>
            <ol className="wm-list">{d.submitSteps.map((s) => <li key={s}>{s}</li>)}</ol>
            <h2 style={{ marginTop: 20 }}>{d.criteriaTitle}</h2>
            <ul className="wm-list">{d.criteria.map((s) => <li key={s}>{s}</li>)}</ul>
          </div>
        </Col>
      </Row>
    </div>
  );
}
