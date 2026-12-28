import { CATEGORY_ICONS } from "@/lib/fun";
import { COVERS } from "@/lib/covers";
import { logoSrc } from "@/lib/logo";

type Cat = { slug: string; icon: string; hue: number };

/** Line icon of a category (emoji for categories added in the admin). */
export function CatIcon({ cat, size = 22 }: { cat: { slug: string; icon: string }; size?: number }) {
  const d = CATEGORY_ICONS[cat.slug];
  if (!d) return <span style={{ fontSize: size * 0.85, lineHeight: 1 }} aria-hidden>{cat.icon}</span>;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ flex: "none" }}>
      <path d={d} />
    </svg>
  );
}

/** Stable small number from a slug, so sites of one category do not all get the same drawing. */
const seed = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/** 16:9 cover: the editor's picture, one of our drawings, or a pattern in the category colour. */
export default function Cover({ site, big = false }: { site: { slug: string; name: string; imageUrl?: string | null; category: Cat }; big?: boolean }) {
  if (site.imageUrl)
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="fun-cover" src={logoSrc(site.imageUrl, big ? 640 : 320)} alt="" loading={big ? "eager" : "lazy"} decoding="async" />;
  const drawn = COVERS[site.slug];
  if (drawn)
    return <svg className="fun-cover" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" aria-hidden style={{ background: drawn[0] }} dangerouslySetInnerHTML={{ __html: drawn[1] }} />;
  const n = seed(site.slug);
  const h = site.category.hue + (n % 25) - 12;
  const path = CATEGORY_ICONS[site.category.slug];
  const turn = ((n >>> 4) % 40) - 20;
  const blobs = [0, 1, 2].map((i) => ({ x: 30 + ((n >>> (i * 5)) % 260), y: 10 + ((n >>> (i * 4 + 2)) % 160), r: 26 + ((n >>> (i * 3)) % 46) }));
  return (
    <svg className="fun-cover" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" aria-hidden style={{ background: `hsl(${h} 88% 92%)` }}>
      {blobs.map((b, i) => <circle key={i} cx={b.x} cy={b.y} r={b.r} fill={`hsl(${h + (i - 1) * 24} 85% ${84 - i * 4}%)`} opacity=".7" />)}
      {path ? (
        <g transform={`translate(160 90) rotate(${turn}) scale(4.6) translate(-12 -12)`} fill="none" stroke={`hsl(${h} 58% 38%)`} strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round">
          <path d={path} />
        </g>
      ) : (
        <text x="160" y="112" textAnchor="middle" fontSize="72">{site.category.icon}</text>
      )}
    </svg>
  );
}
