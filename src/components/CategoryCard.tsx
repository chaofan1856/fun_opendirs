import Link from "next/link";
import { fmt, getDict, ts } from "@/lib/i18n";
import type { Locale } from "@/lib/site";
import { CatIcon } from "./Cover";

export default function CategoryCard({ cat, locale, full = false }: { cat: { slug: string; icon: string; hue: number; name: unknown; description: unknown; count: number }; locale: Locale; full?: boolean }) {
  const d = getDict(locale);
  return (
    <Link href={`/${locale}/category/${cat.slug}`} className="wm-cat" style={{ ["--h" as string]: cat.hue }}>
      <span className="wm-cat-icon fun-cat-icon"><CatIcon cat={cat} /></span>
      <span style={{ minWidth: 0 }}>
        <span className="wm-cat-name">{ts(cat.name, locale)}</span>
        <br />
        <span className="wm-cat-count">{fmt(d.hubToolCount, { n: cat.count })}</span>
        {full && <span className="wm-muted" style={{ display: "block", fontSize: 14, lineHeight: 1.6 }}>{ts(cat.description, locale)}</span>}
      </span>
    </Link>
  );
}
