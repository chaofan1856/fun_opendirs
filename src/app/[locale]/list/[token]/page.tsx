import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import ToolGrid from "@/components/ToolGrid";
import { sharedList } from "@/lib/favorites";
import { fmt, getDict } from "@/lib/i18n";
import { SITE_NAME, type Locale } from "@/lib/site";

export const dynamic = "force-dynamic";

type P = { params: Promise<{ locale: Locale; token: string }> };
const load = cache(sharedList);

/** noindex: the name is written by a member and the content repeats the listings. */
export async function generateMetadata({ params }: P) {
  const { locale, token } = await params;
  const list = await load(token);
  if (!list) return {};
  const description = fmt(getDict(locale).listSub, { n: list.tools.length, site: SITE_NAME });
  return { title: list.name, description, openGraph: { title: list.name, description }, robots: { index: false, follow: true } };
}

/** Public page of a member's shared group. Shows only the group's name and tools, never who made it. */
export default async function SharedListPage({ params }: P) {
  const { locale, token } = await params;
  const list = await load(token);
  if (!list) notFound();
  const d = getDict(locale);
  return (
    <div className="wm-container">
      <div className="wm-page-hero">
        <h1 className="wm-h1" style={{ overflowWrap: "anywhere" }}>{list.name}</h1>
        <p className="wm-muted">{fmt(d.listSub, { n: list.tools.length, site: SITE_NAME })}</p>
      </div>
      <ToolGrid tools={list.tools} locale={locale} emptyText={d.noResults} />
      <p style={{ textAlign: "center", margin: "36px 0" }}>
        <Link href={`/${locale}/account`} className="wm-grad-btn od-btn">{d.listCta} →</Link>
      </p>
    </div>
  );
}
