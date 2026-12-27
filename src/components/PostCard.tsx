import Link from "next/link";
import { fmt, fmtDate, getDict, ts } from "@/lib/i18n";
import type { Locale } from "@/lib/site";

type P = {
  slug: string;
  title: unknown;
  excerpt: unknown;
  coverUrl: string | null;
  publishedAt: Date | null;
  minutes?: Partial<Record<Locale, number>>;
  hub?: { slug: string; name: unknown; icon: string; hue: number } | null;
};

/** Article card. Without a cover image it draws a generated gradient cover so the grid never looks empty. */
export default function PostCard({ post, locale, big = false }: { post: P; locale: Locale; big?: boolean }) {
  const d = getDict(locale);
  const title = ts(post.title, locale);
  const hue = post.hub?.hue ?? (post.slug.split("").reduce((a, c) => a + c.charCodeAt(0), 0) * 7) % 360;
  const mins = post.minutes?.[locale] ?? post.minutes?.en;
  return (
    <Link href={`/${locale}/blog/${post.slug}`} className={`od-post${big ? " od-post-big" : ""}`}>
      <span className="od-post-cover" style={{ ["--h" as string]: hue }}>
        {post.coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={post.coverUrl} alt="" loading="lazy" />
        ) : (
          <span className="od-post-cover-art" aria-hidden>
            <span>{post.hub?.icon ?? "✦"}</span>
          </span>
        )}
      </span>
      <span className="od-post-body">
        <span className="od-post-meta">
          {post.hub && <span className="od-post-hub">{post.hub.icon} {ts(post.hub.name, locale)}</span>}
          {post.publishedAt && <time dateTime={post.publishedAt.toISOString()}>{fmtDate(post.publishedAt, locale)}</time>}
          {mins ? <span>· {fmt(d.minRead, { n: mins })}</span> : null}
        </span>
        <span className="od-post-title">{title}</span>
        <span className="od-post-excerpt">{ts(post.excerpt, locale)}</span>
        <span className="wm-link od-post-more">{d.readMore} →</span>
      </span>
    </Link>
  );
}
