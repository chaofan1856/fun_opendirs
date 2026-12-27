import { Breadcrumb, Col, Empty, Row } from "antd";
import Link from "next/link";
import HubCard from "@/components/HubCard";
import JsonLd from "@/components/JsonLd";
import { getHubs } from "@/lib/lists";
import { getDict, ts } from "@/lib/i18n";
import { breadcrumbJsonLd, buildMetadata, itemListJsonLd } from "@/lib/seo";
import type { Locale } from "@/lib/site";

export const revalidate = 600;
type P = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: P) {
  const { locale } = await params;
  const d = getDict(locale);
  return buildMetadata({ locale, path: "/lists", title: d.hubs, description: d.hubsSub });
}

export default async function HubsIndex({ params }: P) {
  const { locale } = await params;
  const d = getDict(locale);
  const hubs = await getHubs();
  const crumbs = [
    { name: d.home, path: `/${locale}` },
    { name: d.hubs, path: `/${locale}/lists` },
  ];
  return (
    <div className="wm-container">
      <JsonLd data={[breadcrumbJsonLd(crumbs), itemListJsonLd(d.hubs, hubs.map((h) => ({ name: ts(h.name, locale), path: `/${locale}/lists/${h.slug}` })))]} />
      <div className="wm-page-hero">
        <Breadcrumb style={{ marginBottom: 16 }} items={crumbs.map((c, i) => ({ title: i < crumbs.length - 1 ? <Link href={c.path}>{c.name}</Link> : c.name }))} />
        <h1 className="wm-h1">{d.hubs}</h1>
        <p className="wm-muted" style={{ fontSize: 16, lineHeight: 1.7, maxWidth: 860, margin: "0 0 24px" }}>{d.hubsSub}</p>
      </div>
      {!hubs.length && <Empty style={{ padding: 64 }} />}
      <Row gutter={[16, 16]}>
        {hubs.map((h) => (
          <Col key={h.slug} xs={24} sm={12} lg={8}>
            <HubCard hub={h} locale={locale} />
          </Col>
        ))}
      </Row>
    </div>
  );
}
