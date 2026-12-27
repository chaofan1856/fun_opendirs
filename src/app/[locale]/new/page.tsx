import Listing, { listingQuery } from "@/components/Listing";
import { getDict } from "@/lib/i18n";
import { isGated } from "@/lib/members";
import { hasFacetFilters, parseFilters } from "@/lib/queries";
import { buildMetadata } from "@/lib/seo";
import { SITE_NAME, type Locale } from "@/lib/site";

type P = { params: Promise<{ locale: Locale }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params, searchParams }: P) {
  const { locale } = await params;
  const f = parseFilters(await searchParams);
  const d = getDict(locale);
  return buildMetadata({
    locale,
    path: "/new" + (f.page && f.page > 1 ? `?page=${f.page}` : ""),
    title: `${d.newTools} - ${SITE_NAME}`,
    description: d.newMetaDesc,
    noindex: hasFacetFilters({ ...f, sort: "popular" }) || (await isGated(f.page)),
  });
}

export default async function NewPage({ params, searchParams }: P) {
  const { locale } = await params;
  const sp = await searchParams;
  const d = getDict(locale);
  const f = parseFilters(sp);
  return (
    <Listing
      locale={locale}
      basePath={`/${locale}/new`}
      title={d.newTools}
      intro={d.newMetaDesc}
      crumbs={[{ name: d.home, path: `/${locale}` }, { name: d.newTools, path: `/${locale}/new` }]}
      filters={{ ...f, sort: sp.sort ? f.sort : "new" }}
      defaultSort="new"
      query={listingQuery(sp)}
    />
  );
}
