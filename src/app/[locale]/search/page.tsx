import Listing, { listingQuery } from "@/components/Listing";
import { getDict } from "@/lib/i18n";
import { parseFilters } from "@/lib/queries";
import { buildMetadata } from "@/lib/seo";
import type { Locale } from "@/lib/site";

type P = { params: Promise<{ locale: Locale }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params, searchParams }: P) {
  const { locale } = await params;
  const { q } = parseFilters(await searchParams);
  const d = getDict(locale);
  // internal search results are never indexed (thin/duplicate content); links are still followed
  return buildMetadata({ locale, path: "/search", title: q ? `${q} - ${d.search}` : d.search, description: d.siteDescription, noindex: true });
}

export default async function SearchPage({ params, searchParams }: P) {
  const { locale } = await params;
  const sp = await searchParams;
  const d = getDict(locale);
  const filters = parseFilters(sp);
  return (
    <Listing
      locale={locale}
      basePath={`/${locale}/search`}
      title={filters.q ? `${d.search}: “${filters.q}”` : d.search}
      crumbs={[
        { name: d.home, path: `/${locale}` },
        { name: d.search, path: `/${locale}/search` },
      ]}
      filters={filters}
      query={listingQuery(sp)}
    />
  );
}
