import Link from "next/link";
import { fmt, getDict, newsletterLabels } from "@/lib/i18n";
import { HONEYPOT_PATH, LOCALES, PARENT_URL, SITE_NAME, type Locale } from "@/lib/site";
import type { OfficialAccount } from "@/lib/settings";
import AccountButton from "./AccountButton";
import FollowUs from "./FollowUs";
import LangSwitch from "./LangSwitch";
import MobileSearch from "./MobileSearch";
import Logo from "./Logo";
import NewsletterForm from "./NewsletterForm";
import SearchBox from "./SearchBox";
import { Shuffle } from "./Shuffle";
import SocialIcon from "./SocialIcon";

type NavHub = { slug: string; name: string; icon: string; hue: number; tagline: string };

function HubMenu({ locale, hubs, label }: { locale: Locale; hubs: NavHub[]; label: string }) {
  return (
    <div className="od-drop">
      <Link href={`/${locale}/lists`} className="od-drop-trigger" aria-haspopup="true">
        {label} <span aria-hidden className="od-caret">▾</span>
      </Link>
      {hubs.length > 0 && (
        <div className="od-drop-panel" role="menu">
          {hubs.map((h) => (
            <Link key={h.slug} href={`/${locale}/lists/${h.slug}`} role="menuitem" className="od-drop-item" style={{ ["--h" as string]: h.hue }}>
              <span className="od-drop-icon" aria-hidden>{h.icon}</span>
              <span style={{ minWidth: 0 }}>
                <b>{h.name}</b>
                <small>{h.tagline}</small>
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/** "Submit" dropdown: list a tool for free, or request an ad. */
function SubmitMenu({ locale }: { locale: Locale }) {
  const d = getDict(locale);
  const items = [
    { href: `/${locale}/submit`, icon: "➕", hue: 250, title: d.submit, sub: d.submitToolCardSub },
    { href: `/${locale}/submit/ad`, icon: "📣", hue: 30, title: d.submitAd, sub: d.submitAdCardSub },
  ];
  return (
    <div className="od-drop">
      <Link href={`/${locale}/submit`} className="od-drop-trigger" aria-haspopup="true">
        {d.submitMenu} <span aria-hidden className="od-caret">▾</span>
      </Link>
      <div className="od-drop-panel od-drop-narrow" role="menu">
        {items.map((it) => (
          <Link key={it.href} href={it.href} role="menuitem" className="od-drop-item" style={{ ["--h" as string]: it.hue }}>
            <span className="od-drop-icon" aria-hidden>{it.icon}</span>
            <span style={{ minWidth: 0 }}>
              <b>{it.title}</b>
              <small>{it.sub}</small>
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}

export function SiteHeader({ locale, hubs, follow = [] }: { locale: Locale; hubs: NavHub[]; follow?: OfficialAccount[] }) {
  const d = getDict(locale);
  const links = [
    { href: `/${locale}/browse`, label: d.browse },
  ];
  const more = [{ href: `/${locale}/new`, label: d.newTools }];
  return (
    <header className="wm-header">
      <div className="wm-container wm-header-inner">
        <Link href={`/${locale}`} aria-label={SITE_NAME}>
          <Logo size={32} id="hd" />
        </Link>
        <nav className="wm-nav" aria-label="main">
          <Link href={`/${locale}/roam`} className="wm-nav-ai fun-nav-roam"><Shuffle size={16} /> {d.roam}</Link>
          {links.map((l) => (
            <Link key={l.href} href={l.href}>{l.label}</Link>
          ))}
          <HubMenu locale={locale} hubs={hubs} label={d.hubs} />
          {more.map((l) => (
            <Link key={l.href} href={l.href}>{l.label}</Link>
          ))}
          <SubmitMenu locale={locale} />
          <a href={PARENT_URL}>{d.aiSite}</a>
        </nav>
        <div className="wm-header-search">
          <SearchBox locale={locale} placeholder={d.searchPlaceholder} />
        </div>
        <FollowUs accounts={follow} labels={{ title: d.followUs, sub: d.followUsSub, follow: d.followBtn }} />
        <MobileSearch locale={locale} placeholder={d.searchPlaceholder} label={d.search} />
        <LangSwitch locale={locale} />
        <AccountButton locale={locale} signIn={d.authSignIn} account={d.authAccount} />
      </div>
    </header>
  );
}

export function SiteFooter({
  locale,
  categories,
  hubs,
  social,
  hasBlog,
}: {
  locale: Locale;
  hasBlog: boolean;
  categories: { slug: string; name: string }[];
  hubs: NavHub[];
  social: { name: string; url: string }[];
}) {
  const d = getDict(locale);
  const year = new Date().getFullYear();
  return (
    <footer className="od-footer">
      <div className="wm-container">
        <div className="od-footer-cta">
          <div>
            <h2>{d.footerCtaTitle}</h2>
            <p>{fmt(d.footerCtaSub, { langs: LOCALES.length })}</p>
          </div>
          <div className="od-footer-cta-actions">
            <Link href={`/${locale}/submit`} className="wm-grad-btn od-btn">{d.submit} →</Link>
            <Link href={`/${locale}/submit/ad`} className="od-btn od-btn-ghost">{d.submitAd}</Link>
          </div>
        </div>

        <div style={{ margin: "0 0 28px" }}>
          <NewsletterForm locale={locale} source="footer" labels={newsletterLabels(locale)} compact />
        </div>

        <div className="od-footer-grid">
          <div className="od-footer-brand">
            <Logo size={34} id="ft" />
            <p>{d.siteDescription}</p>
            {social.length > 0 && (
              <div className="od-social" aria-label={d.followUs}>
                <span className="od-social-label">{d.followUs}</span>
                {social.map((s) => (
                  <a key={s.url} href={s.url} target="_blank" rel="noopener me" aria-label={s.name} title={s.name}>
                    <SocialIcon name={s.name} />
                  </a>
                ))}
              </div>
            )}
          </div>
          <div>
            <h3>{d.categories}</h3>
            <ul>
              {categories.slice(0, 6).map((c) => (
                <li key={c.slug}><Link href={`/${locale}/category/${c.slug}`}>{c.name}</Link></li>
              ))}
              <li><Link href={`/${locale}/categories`} className="od-more">{d.allCategories} →</Link></li>
            </ul>
          </div>
          <div>
            <h3>{d.hubs}</h3>
            <ul>
              {hubs.slice(0, 6).map((h) => (
                <li key={h.slug}><Link href={`/${locale}/lists/${h.slug}`}>{h.icon} {h.name}</Link></li>
              ))}
              <li><Link href={`/${locale}/lists`} className="od-more">{d.viewAll} →</Link></li>
            </ul>
          </div>
          <div>
            <h3>{d.footerProduct}</h3>
            <ul>
              <li><Link href={`/${locale}/roam`}>{d.roam}</Link></li>
              <li><Link href={`/${locale}/browse`}>{d.allSites}</Link></li>
              <li><Link href={`/${locale}/new`}>{d.newTools}</Link></li>
              <li><Link href={`/${locale}/submit`}>{d.submit}</Link></li>
              <li><Link href={`/${locale}/submit/ad`}>{d.submitAd}</Link></li>
              <li><Link href={`/${locale}/advertise`}>{d.advertise}</Link></li>
            </ul>
          </div>
          <div>
            <h3>{d.footerResources}</h3>
            <ul>
              <li><a href={PARENT_URL}>{d.aiSite}</a></li>
              {hasBlog && <li><Link href={`/${locale}/blog`}>{d.blog}</Link></li>}
              <li><Link href={`/${locale}/about`}>{d.editorialPolicy}</Link></li>
              {hasBlog && <li><a href={`/${locale}/blog/feed.xml`}>RSS</a></li>}
              <li><a href="/llms.txt">llms.txt</a></li>
              <li><a href="/api/v1/sites">JSON API</a></li>
              <li><a href="/sitemap.xml">Sitemap</a></li>
            </ul>
          </div>
        </div>

        <div className="od-footer-bottom">
          <span>© {year} {SITE_NAME}</span>
          <span className="od-footer-note">{d.footerNote}</span>
          <BuiltBy zh={locale === "zh"} />
        </div>
        {/* honeypot for scrapers: invisible, and robots.txt disallows it, so only crawlers that ignore robots.txt follow it (src/lib/shield.ts) */}
        <a href={HONEYPOT_PATH} rel="nofollow" tabIndex={-1} aria-hidden="true" style={{ display: "none" }}>catalog export</a>
      </div>
    </footer>
  );
}

/** URL of page `p` of a listing, keeping its filters. */
export function pageHref(base: string, p: number, query: Record<string, string | undefined> = {}) {
  const sp = new URLSearchParams(Object.entries(query).filter(([, v]) => v) as [string, string][]);
  if (p > 1) sp.set("page", String(p));
  const s = sp.toString();
  return s ? `${base}?${s}` : base;
}

export function Pager({ base, page, pages, query = {} }: { base: string; page: number; pages: number; query?: Record<string, string | undefined> }) {
  if (pages <= 1) return null;
  const href = (p: number) => pageHref(base, p, query);
  const nums = new Set([1, pages, page - 2, page - 1, page, page + 1, page + 2].filter((n) => n >= 1 && n <= pages));
  const list = [...nums].sort((a, b) => a - b);
  return (
    <nav className="wm-pager" aria-label="pagination">
      {page > 1 && <a href={href(page - 1)} rel="prev">‹</a>}
      {list.map((n, i) => (
        <span key={n} style={{ display: "contents" }}>
          {i > 0 && n - list[i - 1] > 1 && <span style={{ border: "none", background: "none" }}>…</span>}
          {n === page ? <span className="active" aria-current="page">{n}</span> : <a href={href(n)}>{n}</a>}
        </span>
      ))}
      {page < pages && <a href={href(page + 1)} rel="next">›</a>}
    </nav>
  );
}

/** "Built by ctree.io": studio credit at the very bottom of every public page. */
function BuiltBy({ zh }: { zh: boolean }) {
  return (
    <a href="https://ctree.io/" target="_blank" rel="noopener" className="od-builtby" title="ctree.io">
      <span>{zh ? "由" : "Built by"}</span>
      <svg width="18" height="18" viewBox="0 0 34 34" aria-hidden>
        <rect width="34" height="34" rx="9" fill="#0E1512" />
        <path d="M17 27V14M17 19l-6-5M17 17l6-6" stroke="#F6F7F2" strokeWidth="2.2" strokeLinecap="round" fill="none" />
        <circle cx="11" cy="13.5" r="2.4" fill="#F6F7F2" />
        <circle cx="23" cy="10.5" r="2.4" fill="#F6F7F2" />
        <circle cx="17" cy="12" r="2.6" fill="#C8F169" />
      </svg>
      <b>ctree.io</b>
      {zh && <span>打造</span>}
      <i aria-hidden>↗</i>
    </a>
  );
}
