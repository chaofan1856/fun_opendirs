import type { Metadata } from "next";
import { hasLocale, listJoin, ts } from "./i18n";
import { LOCALES, LOCALE_META, SITE_NAME, SITE_URL, abs, type Locale } from "./site";
import type { ToolFull } from "./queries";

/** Cut on a word/sentence boundary so search engines never truncate mid-word. */
export function clip(s: string, max: number): string {
  const clean = s.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const at = Math.max(cut.lastIndexOf(" "), cut.lastIndexOf("，"), cut.lastIndexOf("。"), cut.lastIndexOf(","), cut.lastIndexOf("、"));
  return (at > max * 0.6 ? cut.slice(0, at) : cut).replace(/[,，.。;；:\s、]+$/, "") + "…";
}

/** CJK scripts carry more meaning per character, so their descriptions are shorter. */
const DESC_MAX: Partial<Record<Locale, number>> = { zh: 90, ja: 100, ko: 110 };

/**
 * A meta description that names example tools: as many of `names` as fit the length limit, so the sentence is
 * never cut mid-list; `fallback` when not even one fits.
 */
export function withExamples(locale: Locale, names: string[], build: (list: string) => string, fallback: string): string {
  const max = DESC_MAX[locale] ?? 155;
  for (let k = names.length; k > 0; k--) {
    const text = build(listJoin(names.slice(0, k), locale));
    if (text.length <= max) return text;
  }
  return fallback;
}

type MetaInput = {
  locale: Locale;
  /** Path without the locale prefix, e.g. "/sites/chatgpt" ("" for the home page). */
  path: string;
  title: string;
  description: string;
  image?: string | null;
  noindex?: boolean;
  type?: "website" | "article";
  /** Locales this page really exists in (default: all). Others get no hreflang entry. */
  locales?: readonly Locale[];
};

export function buildMetadata(m: MetaInput): Metadata {
  const locales = m.locales ?? LOCALES;
  const own = locales.includes(m.locale);
  // A page shown in a locale it has no content for is a fallback copy: canonical points at English, noindex.
  const canonical = abs(`/${own ? m.locale : "en"}${m.path}`);
  const title = clip(m.title, 60);
  const description = clip(m.description, DESC_MAX[m.locale] ?? 155);
  const languages: Record<string, string> = {};
  for (const l of locales) languages[LOCALE_META[l].hreflang] = abs(`/${l}${m.path}`);
  languages["x-default"] = abs(`/en${m.path}`);
  const noindex = m.noindex || !own;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical, languages },
    robots: noindex ? { index: false, follow: true } : { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 },
    openGraph: {
      type: m.type ?? "website",
      url: abs(`/${m.locale}${m.path}`),
      title,
      description,
      siteName: SITE_NAME,
      locale: LOCALE_META[m.locale].og,
      alternateLocale: locales.filter((l) => l !== m.locale).map((l) => LOCALE_META[l].og),
      images: [{ url: m.image || abs(`/og?locale=${m.locale}`) }],
    },
    twitter: { card: "summary_large_image", title, description },
  };
}

/** Locales a tool has real (non-fallback) content in. English is always considered present. */
export function toolLocales(tool: { description: unknown }): Locale[] {
  return LOCALES.filter((l) => l === "en" || hasLocale(tool.description, l));
}

// ---------------------------------------------------------------- JSON-LD

export function orgJsonLd(sameAs: string[] = []) {
  return { "@context": "https://schema.org", "@type": "Organization", "@id": SITE_URL + "/#org", name: SITE_NAME, url: SITE_URL, logo: SITE_URL + "/icon.svg", ...(sameAs.length ? { sameAs } : {}) };
}

export function websiteJsonLd(locale: Locale) {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": SITE_URL + "/#website",
    name: SITE_NAME,
    url: abs(`/${locale}`),
    inLanguage: LOCALE_META[locale].hreflang,
    publisher: { "@id": SITE_URL + "/#org" },
    potentialAction: {
      "@type": "SearchAction",
      target: { "@type": "EntryPoint", urlTemplate: abs(`/${locale}/search?q={search_term_string}`) },
      "query-input": "required name=search_term_string",
    },
  };
}

export function breadcrumbJsonLd(items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: abs(it.path) })),
  };
}

export function itemListJsonLd(name: string, items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name,
    numberOfItems: items.length,
    itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, url: abs(it.path), name: it.name })),
  };
}

export function faqJsonLd(faqs: { q: string; a: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
}

/** Minimum number of real reviews before aggregateRating is emitted (Toolify emits fake ratings - we don't). */
export const MIN_REVIEWS_FOR_RATING = 3;

/** The listed site as a WebSite entity, described by our page. */
export function toolJsonLd(tool: ToolFull, locale: Locale) {
  const ld: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: tool.name,
    url: tool.url,
    description: `${ts(tool.tagline, locale)} ${toolDescription(tool, locale)}`,
    genre: ts(tool.category.name, locale),
    image: tool.imageUrl || undefined,
    isAccessibleForFree: true,
    ...(tool.textLang === "en" || tool.textLang === "zh" ? { inLanguage: tool.textLang } : {}),
    mainEntityOfPage: { "@type": "WebPage", url: abs(`/${locale}/sites/${tool.slug}`), dateModified: (tool.lastVerifiedAt ?? tool.updatedAt).toISOString(), datePublished: tool.publishedAt?.toISOString() },
  };
  if (tool.ratingCount >= MIN_REVIEWS_FOR_RATING) {
    ld.aggregateRating = { "@type": "AggregateRating", ratingValue: tool.ratingAvg.toFixed(1), ratingCount: tool.ratingCount, bestRating: 5, worstRating: 1 };
  }
  return ld;
}

// "is a" / "es una" / "是一个" ... after a leading product name, in the 13 site languages
const LEAD_COPULA =
  /^(?:(?:is|are|es|son|est|sont|é|são|adalah|merupakan|là|это)\s+(?:(?:an?|the|una?|un|une|um|uma|o|el|la|le|sebuah|một)\s+)?|(?:是|为)(?:一个|一款|一种|一家|一套)?|(?:とは|は)|(?:이란|란|은|는)\s*)/i;
const LEAD_PUNCT = /^[\s:：,，、;；\-–—]+/;

/** Tagline with a repeated product name taken off the front: "SmartSuite is a work platform" -> "Work platform". */
export function stripLeadingName(name: string, text: string) {
  const t = text.trim();
  if (!name || !t.toLowerCase().startsWith(name.toLowerCase())) return t;
  const next = t.charAt(name.length);
  if (/['’]/.test(next) || (/^[\p{L}\p{N}]/u.test(next) && /^[\x20-\x7e]/.test(next))) return t; // "Notion's", "Notionlike"
  const rest = t.slice(name.length).replace(LEAD_PUNCT, "").replace(LEAD_COPULA, "").replace(LEAD_PUNCT, "").trim();
  if (rest.length < 8) return t;
  return rest.charAt(0).toLocaleUpperCase() + rest.slice(1);
}

export function toolMetaTitle(tool: { name: string; tagline: unknown }, locale: Locale) {
  const tag = stripLeadingName(tool.name, ts(tool.tagline, locale)).replace(/[.。]$/, "");
  return `${tool.name}${["zh", "ja"].includes(locale) ? "：" : ": "}${tag}`;
}

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/**
 * Tool description with a near-duplicate opening sentence removed (text copied from the site's meta
 * description often repeats itself: "X is a platform for teams. X is a platform that lets teams ...").
 */
export function dedupeLead(text: string) {
  const parts = text.trim().split(/(?<=[.!?。！？])\s*/);
  if (parts.length < 2) return text.trim();
  const [a, b] = [norm(parts[0]), norm(parts[1])];
  const n = Math.min(24, a.length, b.length);
  if (n < 12 || a.slice(0, n) !== b.slice(0, n)) return text.trim();
  const keep = parts[1].length >= parts[0].length ? 1 : 0;
  return parts.filter((_, i) => i !== 1 - keep).join(/[\u3000-\u9fff]/.test(text) ? "" : " ");
}

/** The tool's description in this locale, cleaned for display (see dedupeLead). */
export const toolDescription = (tool: { description: unknown }, locale: Locale) => dedupeLead(ts(tool.description, locale));
