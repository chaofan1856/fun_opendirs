import { Breadcrumb, Rate, Tag } from "antd";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import AdSlot from "@/components/AdSlot";
import JsonLd from "@/components/JsonLd";
import KeyFacts from "@/components/KeyFacts";
import { ReviewForm, ViewTracker, VisitButton } from "@/components/ToolActions";
import Cover, { CatIcon } from "@/components/Cover";
import { SiteChips, ToolLogo } from "@/components/ToolCard";
import SaveButton from "@/components/SaveButton";
import { Shuffle } from "@/components/Shuffle";
import ToolGrid from "@/components/ToolGrid";
import { fmtDate, getDict, hasLocale, ts } from "@/lib/i18n";
import { getSimilar, getToolBySlug, getToolRedirect } from "@/lib/queries";
import { postsForTool } from "@/lib/blog";
import StickyVisit from "@/components/StickyVisit";
import { breadcrumbJsonLd, buildMetadata, toolJsonLd, toolDescription, toolLocales, toolMetaTitle } from "@/lib/seo";
import type { Locale } from "@/lib/site";
import { visitLink } from "@/lib/url";

export const revalidate = 600;
export const dynamicParams = true;
export function generateStaticParams() {
  return []; // rendered on first request, then cached (ISR) - keeps builds fast at 100k+ tools
}

type P = { params: Promise<{ locale: Locale; slug: string }> };

export async function generateMetadata({ params }: P) {
  const { locale, slug } = await params;
  const tool = await getToolBySlug(slug);
  if (!tool || tool.status === "DRAFT" || tool.status === "REJECTED") return { title: { absolute: "Page not found | opendirs fun" } };
  return buildMetadata({
    locale,
    path: `/sites/${slug}`,
    title: toolMetaTitle(tool, locale),
    description: toolDescription(tool, locale),
    image: tool.imageUrl || tool.logoUrl,
    type: "article",
    // PENDING tools are visible by direct link for the submitter, but not indexed until approved
    noindex: tool.status !== "PUBLISHED",
    // only locales with a real translation get hreflang; others are fallback copies (noindex, canonical -> en)
    locales: toolLocales(tool),
  });
}

export default async function ToolPage({ params }: P) {
  const { locale, slug } = await params;
  const tool = await getToolBySlug(slug);
  if (!tool || tool.status === "DRAFT" || tool.status === "REJECTED") {
    // old URL of a renamed or merged tool -> 308 to the current page
    const to = await getToolRedirect(slug);
    if (to) permanentRedirect(`/${locale}/sites/${to}`);
    notFound();
  }
  const d = getDict(locale);
  const name = tool.name;
  const translated = toolLocales(tool).includes(locale);
  const catName = ts(tool.category.name, locale);

  if (tool.status === "DEAD") {
    return (
      <div className="wm-container wm-section">
        <h1 className="wm-h1">{name}</h1>
        <p className="wm-muted">{d.dead}</p>
        <Link className="wm-link" href={`/${locale}/category/${tool.category.slug}`}>
          {catName} →
        </Link>
      </div>
    );
  }

  const [similar, guides] = await Promise.all([getSimilar(tool.id, tool.categoryId, 4), postsForTool(tool.id)]);
  const visit = visitLink(tool);
  const howto = hasLocale(tool.howto, locale) ? ts(tool.howto, locale) : "";
  const crumbs = [
    { name: d.home, path: `/${locale}` },
    { name: catName, path: `/${locale}/category/${tool.category.slug}` },
    { name, path: `/${locale}/sites/${tool.slug}` },
  ];

  return (
    <div className="wm-container" style={{ paddingTop: 20 }}>
      <JsonLd data={[toolJsonLd(tool, locale), breadcrumbJsonLd(crumbs)]} />
      <ViewTracker toolId={tool.id} />
      <Breadcrumb
        style={{ marginBottom: 20 }}
        items={crumbs.map((c, i) => ({ title: i < crumbs.length - 1 ? <Link href={c.path}>{c.name}</Link> : c.name }))}
      />

      <div className="od-tool-layout">
        <div className="od-tool-hero">
            {!translated && <p className="wm-note">{d.translatedNote}</p>}
            <div className="wm-panel wm-detail-hero fun-detail">
              <a href={visit.href} rel={visit.rel} target="_blank" tabIndex={-1} aria-hidden className="fun-detail-cover"><Cover site={tool} big /></a>
              <div className="fun-detail-body">
                <h1 className="wm-h1 fun-detail-title">
                  <ToolLogo name={name} src={tool.logoUrl} size={44} className="fun-favicon" priority />
                  <span dir="auto">{name}</span>
                  {tool.verified && <span className="od-verified" title={d.verifiedTip} style={{ fontSize: 13 }}>✓ {d.verified}</span>}
                </h1>
                <p className="fun-detail-lead">{ts(tool.tagline, locale)}</p>
                <div className="fun-detail-tags">
                  <Link href={`/${locale}/category/${tool.category.slug}`} className="fun-cat-link" style={{ ["--h" as string]: tool.category.hue }}><CatIcon cat={tool.category} size={16} /> {catName}</Link>
                  <SiteChips site={tool} d={d} moods={3} />
                  {tool.tags.map(({ tag }) => (
                    <Link key={tag.slug} href={`/${locale}/tag/${tag.slug}`}>
                      <Tag variant="filled">#{ts(tag.name, locale)}</Tag>
                    </Link>
                  ))}
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  <VisitButton toolId={tool.id} href={visit.href} rel={visit.rel} label={d.visit} />
                  <SaveButton toolId={tool.id} locale={locale} labels={{ save: d.meSave, saved: d.meSaved }} full />
                  <Link href={`/${locale}/roam`} className="od-save-full"><Shuffle size={16} /> <span>{d.roam}</span></Link>
                </div>
                {visit.affiliate && <p className="od-aff-note">{d.affiliateDisclosure}</p>}
              </div>
            </div>

        </div>
        <aside className="od-tool-side">
            <div className="wm-panel od-side-facts">
              <h2>{d.beforeOpen}</h2>
              <KeyFacts tool={tool} locale={locale} />
              <p className="wm-muted" style={{ fontSize: 12, marginBottom: 0, marginTop: 12 }}>
                {d.added} {fmtDate(tool.publishedAt ?? tool.createdAt, locale)} · <a href={`/${locale}/sites/${tool.slug}.md`}>Markdown</a>
              </p>
            </div>
            <div className="od-side-extra">
            {guides.length > 0 && (
              <div className="wm-panel">
                <h2>{d.mentionedIn}</h2>
                <ul className="wm-list" style={{ paddingLeft: 18 }}>
                  {guides.map((g) => (
                    <li key={g.slug}>
                      <Link className="wm-link" href={`/${locale}/blog/${g.slug}`}>{ts(g.title, locale)}</Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            </div>
        </aside>
        <article className="od-tool-main">
            <section className="wm-panel" aria-labelledby="overview">
              <h2 id="overview">{d.whyFun}</h2>
              <p style={{ lineHeight: 1.85, fontSize: 16, margin: 0 }}>{toolDescription(tool, locale)}</p>
              {howto && (
                <>
                  <h2 style={{ marginTop: 24 }}>{d.howToPlay}</h2>
                  <p style={{ lineHeight: 1.85, fontSize: 16, margin: 0, whiteSpace: "pre-line" }}>{howto}</p>
                </>
              )}
            </section>

            <section className="wm-panel" aria-labelledby="reviews">
              <h2 id="reviews">
                {d.reviews} {tool.ratingCount > 0 && <Rate disabled allowHalf value={Math.round(tool.ratingAvg * 2) / 2} style={{ fontSize: 16 }} />}{" "}
                {tool.ratingCount > 0 && <span className="wm-muted" style={{ fontSize: 14 }}>{tool.ratingAvg.toFixed(1)} · {tool.ratingCount}</span>}
              </h2>
              {tool.reviews.length === 0 && <p className="wm-muted">{d.noReviews}</p>}
              {tool.reviews.map((r) => (
                <div key={r.id} style={{ borderBottom: "1px solid var(--wm-border)", padding: "12px 0" }}>
                  <Rate disabled value={r.rating} style={{ fontSize: 13 }} /> <strong>{r.authorName}</strong>{" "}
                  {r.userId && <span className="od-rev-verified">✓ {d.revVerified}</span>}{" "}
                  <span className="wm-muted" style={{ fontSize: 12 }}>{fmtDate(r.createdAt, locale)}</span>
                  <p style={{ margin: "6px 0 0", lineHeight: 1.7 }}>{r.content}</p>
                </div>
              ))}
              <div style={{ marginTop: 16 }}>
                <ReviewForm
                  toolId={tool.id}
                  labels={{ writeReview: d.writeReview, yourName: d.yourName, rating: d.rating, content: d.content, send: d.send, reviewThanks: d.reviewThanks, error: d.authErrMail, rate: d.authErrRate }}
                />
              </div>
            </section>
        </article>
      </div>
      <StickyVisit toolId={tool.id} name={name} logo={tool.logoUrl} href={visit.href} rel={visit.rel} label={d.visit} />

      <div className="fun-ad-gap"><AdSlot slot="site_detail" locale={locale} categoryIds={[tool.categoryId]} /></div>

      {similar.length > 0 && (
        <section className="wm-section">
          <div className="wm-section-head">
            <h2 className="wm-h2">{d.similar}</h2>
            <Link className="wm-link" href={`/${locale}/category/${tool.category.slug}`}>{catName} →</Link>
          </div>
          <ToolGrid tools={similar} locale={locale} scroll />
        </section>
      )}
    </div>
  );
}
