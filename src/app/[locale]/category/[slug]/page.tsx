import AdSlot from "@/components/AdSlot";
import { CatIcon } from "@/components/Cover";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import { notFound } from "next/navigation";
import FollowButton from "@/components/FollowButton";
import Listing, { listingQuery } from "@/components/Listing";
import { prisma } from "@/lib/db";
import { fmt, getDict, ts } from "@/lib/i18n";
import { isGated } from "@/lib/members";
import { CATALOG_TAG, hasFacetFilters, parseFilters, topToolsInCategory } from "@/lib/queries";
import { buildMetadata, withExamples } from "@/lib/seo";
import type { Locale } from "@/lib/site";

type P = { params: Promise<{ locale: Locale; slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const getCat = cache(
  unstable_cache(
    async (slug: string) => {
      const cat = await prisma.category.findUnique({ where: { slug }, select: { id: true, slug: true, icon: true, hue: true, name: true, description: true } });
      if (!cat) return null;
      const count = await prisma.tool.count({ where: { status: "PUBLISHED", categoryId: cat.id } });
      return { ...cat, count };
    },
    ["categoryPage"],
    { revalidate: 300, tags: [CATALOG_TAG] },
  ),
);

/** Category blurbs are one short line; the meta description adds the count and the best-known tools in it. */
async function categoryMetaDesc(cat: { id: number; description: unknown; count: number }, locale: Locale) {
  const desc = ts(cat.description, locale);
  if (cat.count < 3) return desc;
  const top = await topToolsInCategory(cat.id, 3);
  const tpl = getDict(locale).categoryMetaDesc;
  return withExamples(locale, top.map((t) => t.name), (list) => fmt(tpl, { desc, n: cat.count, list }), desc);
}

export async function generateMetadata({ params, searchParams }: P) {
  const { locale, slug } = await params;
  const f = parseFilters(await searchParams);
  const cat = await getCat(slug);
  if (!cat) return {};
  const d = getDict(locale);
  return buildMetadata({
    locale,
    path: `/category/${slug}${f.page && f.page > 1 ? `?page=${f.page}` : ""}`,
    title: fmt(d.categoryMetaTitle, { name: ts(cat.name, locale), n: cat.count }),
    description: await categoryMetaDesc(cat, locale),
    // empty categories are thin pages until tools arrive
    noindex: hasFacetFilters(f) || cat.count === 0 || (await isGated(f.page)),
  });
}

export default async function CategoryPage({ params, searchParams }: P) {
  const { locale, slug } = await params;
  const sp = await searchParams;
  const cat = await getCat(slug);
  if (!cat) notFound();
  const d = getDict(locale);
  const name = ts(cat.name, locale);
  return (
    <Listing
      locale={locale}
      basePath={`/${locale}/category/${slug}`}
      title={name}
      icon={<span className="wm-cat-icon fun-cat-icon" style={{ width: 52, height: 52, ["--h" as string]: cat.hue }}><CatIcon cat={cat} size={28} /></span>}
      intro={
        <>
          {ts(cat.description, locale)}
          <div style={{ marginTop: 14 }}>
            <FollowButton categoryId={cat.id} locale={locale} labels={{ follow: d.meFollow, following: d.meFollowing, hint: d.meFollowHint }} />
          </div>
        </>
      }
      crumbs={[
        { name: d.home, path: `/${locale}` },
        { name: d.categories, path: `/${locale}/categories` },
        { name, path: `/${locale}/category/${slug}` },
      ]}
      filters={{ ...parseFilters(sp), category: slug }}
      query={listingQuery(sp)}
      ad={<AdSlot slot="browse_top" locale={locale} categoryIds={[cat.id]} />}
    />
  );
}
