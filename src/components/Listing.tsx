import { Breadcrumb } from "antd";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { getDict } from "@/lib/i18n";
import { canSeeAll, isGated } from "@/lib/members";
import { listTools, type ToolFilters } from "@/lib/queries";
import { breadcrumbJsonLd, itemListJsonLd } from "@/lib/seo";
import type { Locale } from "@/lib/site";
import FilterBar from "./FilterBar";
import JsonLd from "./JsonLd";
import MemberGate from "./MemberGate";
import { Pager, pageHref } from "./SiteChrome";
import ToolGrid from "./ToolGrid";

/** Shared listing layout for browse, category, tag, search and new pages. */
export default async function Listing({
  locale,
  basePath,
  title,
  icon,
  intro,
  crumbs,
  filters,
  query,
  after,
  ad,
  defaultSort = "popular",
}: {
  locale: Locale;
  basePath: string;
  title: string;
  icon?: ReactNode;
  intro?: ReactNode;
  crumbs: { name: string; path: string }[];
  filters: ToolFilters;
  query: Record<string, string | undefined>;
  after?: ReactNode;
  /** sponsored card between the filters and the results */
  ad?: ReactNode;
  defaultSort?: "popular" | "new";
}) {
  const d = getDict(locale);
  // visitors without an account get the first page only: nothing from later pages reaches the browser
  const locked = (await isGated(filters.page)) && !(await canSeeAll());
  const { items: found, total, page: shown, pages } = await listTools(locked ? { ...filters, page: 1 } : filters);
  const items = locked ? [] : found;
  const page = locked ? filters.page! : shown;

  return (
    <div className="wm-container">
      <JsonLd data={[breadcrumbJsonLd(crumbs), ...(locked ? [] : [itemListJsonLd(title, items.map((t) => ({ name: t.name, path: `/${locale}/sites/${t.slug}` })))])]} />
      <div className="wm-page-hero">
        <Breadcrumb
          style={{ marginBottom: 16 }}
          items={crumbs.map((c, i) => ({ title: i < crumbs.length - 1 ? <Link href={c.path}>{c.name}</Link> : c.name }))}
        />
        <h1 className="wm-h1" style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
          {icon}
          <span>{title}</span>
          {page > 1 && <span className="wm-muted" style={{ fontSize: 18, fontWeight: 400 }}>· {d.page.replace("{n}", String(page))}</span>}
        </h1>
        {intro && <div className="wm-muted" style={{ fontSize: 16, lineHeight: 1.7, marginBottom: 22, maxWidth: 860 }}>{intro}</div>}
      </div>
      <Suspense>
        <FilterBar locale={locale} total={total} defaultSort={defaultSort} />
      </Suspense>
      {locked ? (
        <MemberGate locale={locale} total={total} back={pageHref(basePath, 1, query)} next={pageHref(basePath, page, query)} />
      ) : (
        <>
          {ad}
          <ToolGrid tools={items} locale={locale} emptyText={d.noResults} />
          <Pager base={basePath} page={page} pages={pages} query={query} />
        </>
      )}
      {after}
    </div>
  );
}

export function listingQuery(sp: Record<string, string | string[] | undefined>) {
  const out: Record<string, string | undefined> = {};
  for (const k of ["q", "t", "mood", "quiet", "easy", "sort"]) {
    const v = sp[k];
    out[k] = Array.isArray(v) ? v[0] : v;
  }
  return out;
}
