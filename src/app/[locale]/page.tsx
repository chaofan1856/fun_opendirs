import { Col, Row } from "antd";
import Link from "next/link";
import CategoryCard from "@/components/CategoryCard";
import HubCard from "@/components/HubCard";
import PostCard from "@/components/PostCard";
import JsonLd from "@/components/JsonLd";
import Picker from "@/components/Picker";
import { Shuffle } from "@/components/Shuffle";
import ToolGrid from "@/components/ToolGrid";
import { listPosts } from "@/lib/blog";
import { getHubs } from "@/lib/lists";
import { getSetting, pageFaqs, socialLinks } from "@/lib/settings";
import { fmt, getDict } from "@/lib/i18n";
import { getCategories, getFeatured, getLatest, getStats } from "@/lib/queries";
import { buildMetadata, faqJsonLd, itemListJsonLd, orgJsonLd, websiteJsonLd } from "@/lib/seo";
import { LOCALE_META, SITE_NAME, type Locale } from "@/lib/site";

export const revalidate = 300;

type P = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: P) {
  const { locale } = await params;
  const d = getDict(locale);
  const seo = await getSetting("seo");
  return buildMetadata({ locale, path: "", title: seo.title?.[locale] || `${SITE_NAME} - ${d.siteTagline}`, description: seo.description?.[locale] || d.siteDescription });
}

export default async function Home({ params }: P) {
  const { locale } = await params;
  const d = getDict(locale);
  const [stats, cats, featured, latest, hubs, blog, social, faqSetting] = await Promise.all([
    getStats(),
    getCategories(),
    getFeatured(8),
    getLatest(8),
    getHubs(),
    listPosts({ take: 3 }),
    getSetting("social"),
    getSetting("faq"),
  ]);
  const visibleCats = cats.filter((c) => c.count > 0);
  const faqs = pageFaqs(faqSetting, "home", locale, d.homeFaq).map((f) => ({ q: f.q, a: fmt(f.a, { tools: stats.tools }) }));
  const intl = LOCALE_META[locale].intl;

  return (
    <>
      <JsonLd
        data={[
          orgJsonLd(socialLinks(social).map((s) => s.url)),
          websiteJsonLd(locale),
          itemListJsonLd(d.featured, featured.map((t) => ({ name: t.name, path: `/${locale}/sites/${t.slug}` }))),
          faqJsonLd(faqs),
        ]}
      />

      <section className="wm-hero fun-hero">
        <div className="wm-container">
          <span className="wm-badge">
            <span className="wm-dot" /> {fmt(d.heroBadge, { tools: stats.tools.toLocaleString(intl) })}
          </span>
          <h1 className="wm-hero-title">
            {d.heroTitleA} <span className="od-grad-text">{d.heroTitleB}</span>
          </h1>
          <p className="wm-hero-sub">{d.heroSub}</p>
          <Picker locale={locale} total={stats.tools} />
        </div>
      </section>

      <div className="wm-container">
        <section className="wm-section wm-reveal">
          <div className="wm-section-head">
            <h2 className="wm-h2">{d.featured}</h2>
            <Link className="wm-link" href={`/${locale}/browse`}>{d.viewAll} →</Link>
          </div>
          <ToolGrid tools={featured} locale={locale} scroll />
        </section>

        <section className="wm-section wm-reveal">
          <div className="wm-section-head">
            <h2 className="wm-h2">{d.categories}</h2>
            <Link className="wm-link" href={`/${locale}/categories`}>{d.allCategories} →</Link>
          </div>
          <Row gutter={[12, 12]}>
            {visibleCats.map((c) => (
              <Col key={c.slug} xs={12} md={8} lg={6}>
                <CategoryCard cat={c} locale={locale} />
              </Col>
            ))}
            <Col xs={12} md={8} lg={6}>
              <Link href={`/${locale}/roam`} className="wm-cat fun-cat-roam">
                <span className="wm-cat-icon"><Shuffle size={22} /></span>
                <span style={{ minWidth: 0 }}>
                  <span className="wm-cat-name">{d.pickUnsure}</span>
                  <br />
                  <span className="wm-cat-count">{d.roam}</span>
                </span>
              </Link>
            </Col>
          </Row>
        </section>

        {hubs.length > 0 && (
          <section className="wm-section wm-reveal">
            <div className="wm-section-head">
              <div>
                <h2 className="wm-h2">{d.hubs}</h2>
                <p className="wm-sub">{d.hubsSub}</p>
              </div>
              <Link className="wm-link" href={`/${locale}/lists`}>{d.viewAll} →</Link>
            </div>
            <Row gutter={[16, 16]} className="od-hscroll">
              {hubs.slice(0, 6).map((h) => (
                <Col key={h.slug} xs={24} sm={12} lg={8}>
                  <HubCard hub={h} locale={locale} />
                </Col>
              ))}
            </Row>
          </section>
        )}

        <section className="wm-section wm-reveal">
          <div className="wm-section-head">
            <h2 className="wm-h2">{d.latest}</h2>
            <Link className="wm-link" href={`/${locale}/new`}>{d.viewAll} →</Link>
          </div>
          <ToolGrid tools={latest} locale={locale} scroll />
        </section>

        {blog.posts.length > 0 && (
          <section className="wm-section wm-reveal">
            <div className="wm-section-head">
              <h2 className="wm-h2">{d.fromBlog}</h2>
              <Link className="wm-link" href={`/${locale}/blog`}>{d.allPosts} →</Link>
            </div>
            <Row gutter={[20, 20]} className="od-hscroll">
              {blog.posts.map((p) => (
                <Col key={p.slug} xs={24} md={8}>
                  <PostCard post={p} locale={locale} />
                </Col>
              ))}
            </Row>
          </section>
        )}

        <section className="wm-section wm-panel wm-reveal">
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
      </div>
    </>
  );
}
