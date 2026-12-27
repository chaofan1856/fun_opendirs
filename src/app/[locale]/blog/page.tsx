import { Breadcrumb, Col, Empty, Row } from "antd";
import Link from "next/link";
import JsonLd from "@/components/JsonLd";
import PostCard from "@/components/PostCard";
import { Pager } from "@/components/SiteChrome";
import { listPosts } from "@/lib/blog";
import { getDict, ts } from "@/lib/i18n";
import { breadcrumbJsonLd, buildMetadata } from "@/lib/seo";
import { SITE_NAME, abs, type Locale } from "@/lib/site";

export const revalidate = 300;
type P = { params: Promise<{ locale: Locale }>; searchParams: Promise<{ page?: string }> };

export async function generateMetadata({ params, searchParams }: P) {
  const { locale } = await params;
  const page = Math.max(1, Number((await searchParams).page) || 1);
  const d = getDict(locale);
  const m = buildMetadata({ locale, path: `/blog${page > 1 ? `?page=${page}` : ""}`, title: page > 1 ? `${d.blog} · ${d.page.replace("{n}", String(page))}` : d.blog, description: d.blogSub });
  return { ...m, alternates: { ...m.alternates, types: { "application/rss+xml": abs(`/${locale}/blog/feed.xml`) } } };
}

export default async function BlogIndex({ params, searchParams }: P) {
  const { locale } = await params;
  const page = Math.max(1, Number((await searchParams).page) || 1);
  const d = getDict(locale);
  const { posts, pages } = await listPosts({ page, take: 13 });
  const crumbs = [
    { name: d.home, path: `/${locale}` },
    { name: d.blog, path: `/${locale}/blog` },
  ];
  const [lead, ...rest] = posts;
  return (
    <div className="wm-container">
      <JsonLd
        data={[
          breadcrumbJsonLd(crumbs),
          {
            "@context": "https://schema.org",
            "@type": "Blog",
            name: `${SITE_NAME} ${d.blog}`,
            url: abs(`/${locale}/blog`),
            blogPost: posts.map((p) => ({
              "@type": "BlogPosting",
              headline: ts(p.title, locale),
              url: abs(`/${locale}/blog/${p.slug}`),
              datePublished: p.publishedAt?.toISOString()
            })),
          },
        ]}
      />
      <div className="wm-page-hero">
        <Breadcrumb style={{ marginBottom: 16 }} items={crumbs.map((c, i) => ({ title: i < crumbs.length - 1 ? <Link href={c.path}>{c.name}</Link> : c.name }))} />
        <h1 className="wm-h1">{d.blog}</h1>
        <p className="wm-muted" style={{ fontSize: 16, lineHeight: 1.7, maxWidth: 860, margin: "0 0 24px" }}>{d.blogSub}</p>
      </div>
      {!posts.length && <Empty description={d.noPosts} style={{ padding: 64 }} />}
      {lead && page === 1 && (
        <div style={{ marginBottom: 20 }}>
          <PostCard post={lead} locale={locale} big />
        </div>
      )}
      <Row gutter={[20, 20]}>
        {(page === 1 ? rest : posts).map((p) => (
          <Col key={p.slug} xs={24} sm={12} lg={8}>
            <PostCard post={p} locale={locale} />
          </Col>
        ))}
      </Row>
      <Pager base={`/${locale}/blog`} page={page} pages={pages} />
    </div>
  );
}
