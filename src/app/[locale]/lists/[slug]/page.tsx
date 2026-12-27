import { Breadcrumb, Col, Row } from "antd";
import Link from "next/link";
import { notFound } from "next/navigation";
import AdSlot from "@/components/AdSlot";
import HubCard from "@/components/HubCard";
import JsonLd from "@/components/JsonLd";
import PostCard from "@/components/PostCard";
import ToolGrid from "@/components/ToolGrid";
import { listPosts } from "@/lib/blog";
import { getHub, getHubs } from "@/lib/lists";
import { getDict, hasLocale, t, ts } from "@/lib/i18n";
import { breadcrumbJsonLd, buildMetadata, faqJsonLd, itemListJsonLd } from "@/lib/seo";
import { LOCALES, SITE_NAME, type Locale } from "@/lib/site";

export const revalidate = 600;
type P = { params: Promise<{ locale: Locale; slug: string }> };

async function load(slug: string) {
  const hub = await getHub(slug);
  return hub?.enabled ? hub : null;
}
const hubLocales = (h: { name: unknown; description: unknown }) => LOCALES.filter((l) => l === "en" || (hasLocale(h.name, l) && hasLocale(h.description, l)));

export async function generateMetadata({ params }: P) {
  const { locale, slug } = await params;
  const hub = await load(slug);
  if (!hub) return {};
  const d = getDict(locale);
  const name = ts(hub.name, locale);
  return buildMetadata({
    locale,
    path: `/lists/${slug}`,
    title: `${name} - ${SITE_NAME}`,
    description: ts(hub.description, locale) || ts(hub.tagline, locale),
    locales: hubLocales(hub),
    noindex: hub.toolCount < 3,
  });
}

export default async function HubPage({ params }: P) {
  const { locale, slug } = await params;
  const hub = await load(slug);
  if (!hub) notFound();
  const d = getDict(locale);
  const [{ posts }, all] = await Promise.all([listPosts({ hubId: hub.id, take: 3 }), getHubs()]);
  const name = ts(hub.name, locale);
  const sections = hub.sections.filter((s) => s.tools.length);
  const faqs = t<{ q: string; a: string }[]>(hub.faqs, locale) ?? [];
  const crumbs = [
    { name: d.home, path: `/${locale}` },
    { name: d.hubs, path: `/${locale}/lists` },
    { name, path: `/${locale}/lists/${slug}` },
  ];
  const others = all.filter((h) => h.slug !== slug);
  return (
    <div style={{ ["--h" as string]: hub.hue }}>
      <JsonLd
        data={[
          breadcrumbJsonLd(crumbs),
          itemListJsonLd(name, sections.flatMap((s) => s.tools).map((x) => ({ name: x.name, path: `/${locale}/sites/${x.slug}` }))),
          ...(faqs.length ? [faqJsonLd(faqs)] : []),
        ]}
      />
      <section className="od-hub-hero">
        <div className="wm-container">
          <Breadcrumb style={{ marginBottom: 18 }} items={crumbs.map((c, i) => ({ title: i < crumbs.length - 1 ? <Link href={c.path}>{c.name}</Link> : c.name }))} />
          <div className="od-hub-hero-row">
            <span className="od-hub-hero-icon" aria-hidden>{hub.icon}</span>
            <div style={{ minWidth: 0 }}>
              <h1 className="wm-h1" style={{ marginBottom: 6 }}>{name}</h1>
              <p className="od-hub-hero-tagline">{ts(hub.tagline, locale)}</p>
            </div>
          </div>
          {ts(hub.description, locale) && <p className="od-hub-hero-desc">{ts(hub.description, locale)}</p>}
          <div className="od-hub-stats">
            <span><b>{hub.toolCount}</b> {d.tools}</span>
          </div>
          {sections.length > 1 && (
            <nav className="od-hub-jump" aria-label={name}>
              {sections.map((s) => (
                <a key={s.id} href={`#s-${s.id}`}>{ts(s.name, locale)} <span>{s.total}</span></a>
              ))}
            </nav>
          )}
        </div>
      </section>

      <div className="wm-container">
        <div className="fun-ad-gap"><AdSlot slot="list_top" locale={locale} /></div>
        {sections.map((s) => (
          <section key={s.id} id={`s-${s.id}`} className="wm-section od-hub-section">
            {sections.length > 1 && (
              <div className="wm-section-head">
                <h2 className="wm-h2">{ts(s.name, locale)} <span className="wm-muted" style={{ fontSize: 15, fontWeight: 500 }}>{s.total}</span></h2>
              </div>
            )}
            <ToolGrid tools={s.tools} locale={locale} scroll />
          </section>
        ))}

        {posts.length > 0 && (
          <section className="wm-section">
            <div className="wm-section-head">
              <h2 className="wm-h2">{d.fromBlog}</h2>
              <Link className="wm-link" href={`/${locale}/blog`}>{d.allPosts} →</Link>
            </div>
            <Row gutter={[20, 20]}>
              {posts.map((p) => (
                <Col key={p.slug} xs={24} md={8}>
                  <PostCard post={p} locale={locale} />
                </Col>
              ))}
            </Row>
          </section>
        )}

        {faqs.length > 0 && (
          <section className="wm-section wm-panel">
            <h2>{d.faq}</h2>
            <dl className="wm-faq">
              {faqs.map((f) => (
                <div key={f.q}>
                  <dt>{f.q}</dt>
                  <dd>{f.a}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        {others.length > 0 && (
          <section className="wm-section">
            <div className="wm-section-head">
              <h2 className="wm-h2">{d.otherHubs}</h2>
              <Link className="wm-link" href={`/${locale}/lists`}>{d.viewAll} →</Link>
            </div>
            <Row gutter={[16, 16]}>
              {others.slice(0, 3).map((h) => (
                <Col key={h.slug} xs={24} sm={12} lg={8}>
                  <HubCard hub={h} locale={locale} />
                </Col>
              ))}
            </Row>
          </section>
        )}
      </div>
    </div>
  );
}
