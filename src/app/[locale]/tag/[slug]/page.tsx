import { notFound } from "next/navigation";
import Listing, { listingQuery } from "@/components/Listing";
import { fmt, getDict, ts } from "@/lib/i18n";
import { isGated } from "@/lib/members";
import { getTagWithCount, hasFacetFilters, parseFilters } from "@/lib/queries";
import { buildMetadata } from "@/lib/seo";
import { SITE_NAME, type Locale } from "@/lib/site";

type P = { params: Promise<{ locale: Locale; slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Tag pages with fewer tools than this are thin content: still useful to users, but noindex. */
const MIN_TOOLS_TO_INDEX = 3;

export async function generateMetadata({ params, searchParams }: P) {
  const { locale, slug } = await params;
  const f = parseFilters(await searchParams);
  const tag = await getTagWithCount(slug);
  if (!tag) return {};
  const d = getDict(locale);
  const name = ts(tag.name, locale);
  return buildMetadata({
    locale,
    path: `/tag/${slug}${f.page && f.page > 1 ? `?page=${f.page}` : ""}`,
    title: `#${name} - ${SITE_NAME}`,
    description: fmt(d.hubToolCount, { n: tag.count }),
    noindex: hasFacetFilters(f) || tag.count < MIN_TOOLS_TO_INDEX || (await isGated(f.page)),
  });
}

export default async function TagPage({ params, searchParams }: P) {
  const { locale, slug } = await params;
  const sp = await searchParams;
  const tag = await getTagWithCount(slug);
  if (!tag) notFound();
  const d = getDict(locale);
  const name = ts(tag.name, locale);
  return (
    <Listing
      locale={locale}
      basePath={`/${locale}/tag/${slug}`}
      title={`#${name}`}
      intro={fmt(d.hubToolCount, { n: tag.count })}
      crumbs={[
        { name: d.home, path: `/${locale}` },
        { name: `#${name}`, path: `/${locale}/tag/${slug}` },
      ]}
      filters={{ ...parseFilters(sp), tag: slug }}
      query={listingQuery(sp)}
    />
  );
}
