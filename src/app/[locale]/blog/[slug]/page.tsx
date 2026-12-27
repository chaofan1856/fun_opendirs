import { Breadcrumb, Col, Row } from "antd";
import Link from "next/link";
import { notFound } from "next/navigation";
import JsonLd from "@/components/JsonLd";
import PostCard from "@/components/PostCard";
import ToolCard from "@/components/ToolCard";
import { getPost, getRelatedPosts, postLocales, readingMinutes, renderPost } from "@/lib/blog";
import { fmt, fmtDate, getDict, ts } from "@/lib/i18n";
import { toCard } from "@/lib/queries";
import { breadcrumbJsonLd, buildMetadata } from "@/lib/seo";
import { LOCALE_META, SITE_NAME, SITE_URL, abs, type Locale } from "@/lib/site";

export const revalidate = 600;
type P = { params: Promise<{ locale: Locale; slug: string }> };

async function load(slug: string) {
  const post = await getPost(slug);
  if (!post || post.status !== "PUBLISHED" || !post.publishedAt || post.publishedAt > new Date()) return null;
  return post;
}

export async function generateMetadata({ params }: P) {
  const { locale, slug } = await params;
  const post = await load(slug);
  if (!post) return {};
  const base = buildMetadata({
    locale,
    path: `/blog/${slug}`,
    title: ts(post.title, locale),
    description: ts(post.excerpt, locale),
    image: post.coverUrl,
    type: "article",
    locales: postLocales(post),
  });
  return {
    ...base,
    keywords: post.keywords,
    authors: [{ name: post.author }],
    openGraph: { ...base.openGraph, type: "article", publishedTime: post.publishedAt!.toISOString(), modifiedTime: post.updatedAt.toISOString(), authors: [post.author] },
  };
}

export default async function PostPage({ params }: P) {
  const { locale, slug } = await params;
  const post = await load(slug);
  if (!post) notFound();
  const d = getDict(locale);
  const locales = postLocales(post);
  const shown = locales.includes(locale) ? locale : "en";
  const md = ts(post.content, shown);
  const [{ blocks, headings }, related] = await Promise.all([renderPost(md), getRelatedPosts(post)]);
  const title = ts(post.title, locale);
  const crumbs = [
    { name: d.home, path: `/${locale}` },
    { name: d.blog, path: `/${locale}/blog` },
    { name: title, path: `/${locale}/blog/${slug}` },
  ];
  const hue = post.hub?.hue ?? 250;
  const tools = post.tools.map(toCard);
  return (
    <article className="wm-container od-article" style={{ ["--h" as string]: hue }}>
      <JsonLd
        data={[
          breadcrumbJsonLd(crumbs),
          {
            "@context": "https://schema.org",
            "@type": "BlogPosting",
            "@id": abs(`/${locale}/blog/${slug}`) + "#article",
            headline: title,
            description: ts(post.excerpt, locale),
            inLanguage: LOCALE_META[shown].hreflang,
            datePublished: post.publishedAt!.toISOString(),
            dateModified: post.updatedAt.toISOString(),
            author: { "@type": "Organization", name: post.author, url: SITE_URL },
            publisher: { "@id": SITE_URL + "/#org" },
            image: post.coverUrl || abs(`/og?locale=${locale}`),
            mainEntityOfPage: abs(`/${locale}/blog/${slug}`),
            keywords: post.keywords.join(", ") || undefined,
            wordCount: md.split(/\s+/).length,
            mentions: tools.map((t) => ({ "@type": "SoftwareApplication", name: t.name, url: abs(`/${locale}/sites/${t.slug}`) })),
          },
        ]}
      />
      <header className="od-article-head">
        <Breadcrumb style={{ marginBottom: 18 }} items={crumbs.map((c, i) => ({ title: i < crumbs.length - 1 ? <Link href={c.path}>{c.name}</Link> : c.name }))} />
        {post.hub && (
          <Link href={`/${locale}/lists/${post.hub.slug}`} className="od-post-hub" style={{ marginBottom: 14 }}>
            {post.hub.icon} {ts(post.hub.name, locale)}
          </Link>
        )}
        <h1 className="od-article-title">{title}</h1>
        <p className="od-article-lede">{ts(post.excerpt, locale)}</p>
        <div className="od-post-meta" style={{ fontSize: 13.5 }}>
          <span>{fmt(d.byAuthor, { name: post.author })}</span>
          <span>· <time dateTime={post.publishedAt!.toISOString()}>{fmt(d.publishedOn, { date: fmtDate(post.publishedAt, locale) })}</time></span>
          {post.updatedAt.getTime() - post.publishedAt!.getTime() > 864e5 && <span>· {fmt(d.updatedOn, { date: fmtDate(post.updatedAt, locale) })}</span>}
          <span>· {fmt(d.minRead, { n: readingMinutes(md) })}</span>
        </div>
        {shown !== locale && <p className="wm-muted" style={{ fontSize: 13, marginTop: 10 }}>ⓘ {d.translatedNote}</p>}
      </header>

      <Row gutter={[{ xs: 0, lg: 40 }, 32]}>
        <Col xs={24} lg={17}>
          {headings.length > 2 && (
            <details className="od-toc-m">
              <summary>{d.toc}</summary>
              <ol>
                {headings.map((h) => (
                  <li key={h.id} className={h.depth === 3 ? "sub" : undefined}>
                    <a href={`#${h.id}`}>{h.text}</a>
                  </li>
                ))}
              </ol>
            </details>
          )}
          <div className="od-prose">
            {blocks.map((b, i) =>
              b.kind === "html" ? (
                <div key={i} dangerouslySetInnerHTML={{ __html: b.html }} />
              ) : (
                <div key={i} className="od-embed">
                  <ToolCard tool={b.tool} locale={locale} />
                </div>
              ),
            )}
          </div>
        </Col>
        <Col xs={24} lg={7}>
          <aside className="od-article-side">
            {headings.length > 2 && (
              <nav className="wm-panel od-toc" aria-label={d.toc}>
                <h2>{d.toc}</h2>
                <ol>
                  {headings.map((h) => (
                    <li key={h.id} className={h.depth === 3 ? "sub" : undefined}>
                      <a href={`#${h.id}`}>{h.text}</a>
                    </li>
                  ))}
                </ol>
              </nav>
            )}
            {tools.length > 0 && (
              <div className="wm-panel">
                <h2>{d.toolsInArticle}</h2>
                <ul className="od-mini-tools">
                  {tools.map((t) => (
                    <li key={t.slug}>
                      <Link href={`/${locale}/sites/${t.slug}`}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {t.logoUrl && <img src={t.logoUrl} alt="" width={24} height={24} loading="lazy" />}
                        <span>{t.name}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </aside>
        </Col>
      </Row>

      {related.length > 0 && (
        <section className="wm-section">
          <div className="wm-section-head">
            <h2 className="wm-h2">{d.relatedPosts}</h2>
            <Link className="wm-link" href={`/${locale}/blog`}>{d.allPosts} →</Link>
          </div>
          <Row gutter={[20, 20]}>
            {related.map((p) => (
              <Col key={p.slug} xs={24} md={8}>
                <PostCard post={p} locale={locale} />
              </Col>
            ))}
          </Row>
        </section>
      )}
      <p className="wm-muted" style={{ fontSize: 12.5 }}>
        <a href={`/${locale}/blog/${slug}.md`}>Markdown</a> · {SITE_NAME}
      </p>
    </article>
  );
}
