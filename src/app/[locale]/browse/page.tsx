import Link from "next/link";
import AdSlot from "@/components/AdSlot";
import { CatIcon } from "@/components/Cover";
import Listing, { listingQuery } from "@/components/Listing";
import { getDict, ts } from "@/lib/i18n";
import { isGated } from "@/lib/members";
import { getCategories, hasFacetFilters, parseFilters } from "@/lib/queries";
import { buildMetadata } from "@/lib/seo";
import { SITE_NAME, type Locale } from "@/lib/site";

type P = { params: Promise<{ locale: Locale }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params, searchParams }: P) {
  const { locale } = await params;
  const f = parseFilters(await searchParams);
  const d = getDict(locale);
  return buildMetadata({
    locale,
    path: "/browse" + (f.page && f.page > 1 ? `?page=${f.page}` : ""),
    title: `${d.allSites} - ${SITE_NAME}`,
    description: d.siteDescription,
    noindex: hasFacetFilters(f) || (await isGated(f.page)),
  });
}

export default async function BrowsePage({ params, searchParams }: P) {
  const { locale } = await params;
  const sp = await searchParams;
  const d = getDict(locale);
  const cats = (await getCategories()).filter((c) => c.count > 0);
  return (
    <Listing
      locale={locale}
      basePath={`/${locale}/browse`}
      title={d.allSites}
      intro={
        <nav className="fun-cat-row" aria-label={d.categories}>
          {cats.map((c) => (
            <Link key={c.slug} href={`/${locale}/category/${c.slug}`} className="fun-cat-link" style={{ ["--h" as string]: c.hue }}>
              <CatIcon cat={c} size={17} /> {ts(c.name, locale)} <small>{c.count}</small>
            </Link>
          ))}
        </nav>
      }
      crumbs={[{ name: d.home, path: `/${locale}` }, { name: d.allSites, path: `/${locale}/browse` }]}
      filters={parseFilters(sp)}
      query={listingQuery(sp)}
      ad={<AdSlot slot="browse_top" locale={locale} />}
    />
  );
}
