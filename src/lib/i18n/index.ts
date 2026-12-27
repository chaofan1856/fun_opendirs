import { LOCALE_META, type Locale } from "../site";
import ar from "./ar";
import bn from "./bn";
import en, { type Dict } from "./en";
import es from "./es";
import fr from "./fr";
import hi from "./hi";
import id from "./id";
import ja from "./ja";
import ko from "./ko";
import pt from "./pt";
import ru from "./ru";
import vi from "./vi";
import zh from "./zh";

export type { Dict };
export type L10n<T = string> = Partial<Record<Locale, T>>;

const dicts: Record<Locale, Dict> = { en, zh, es, hi, ar, fr, bn, pt, ru, id, ja, ko, vi };

/** Labels for the newsletter sign-up form. */
export function newsletterLabels(locale: Locale) {
  const d = getDict(locale);
  return { title: d.nlTitle, sub: d.nlSub, placeholder: d.nlPlaceholder, button: d.nlButton, donePending: d.nlDonePending, doneActive: d.nlDoneActive, invalid: d.nlInvalid };
}

export function getDict(locale: Locale): Dict {
  return dicts[locale] ?? en;
}

/** Pick a localized value from a JSON column, falling back to English, then Chinese. */
export function t<T = string>(v: unknown, locale: Locale): T | undefined {
  if (v == null || typeof v !== "object") return undefined;
  const o = v as L10n<T>;
  const pick = (x: T | undefined) => (x == null || (typeof x === "string" && !x) || (Array.isArray(x) && !x.length) ? undefined : x);
  return pick(o[locale]) ?? pick(o.en) ?? pick(o.zh);
}
export function ts(v: unknown, locale: Locale): string {
  return t<string>(v, locale) ?? "";
}
export function ta(v: unknown, locale: Locale): string[] {
  return t<string[]>(v, locale) ?? [];
}
/** True when the JSON column has real content in this locale (no fallback). */
export function hasLocale(v: unknown, locale: Locale): boolean {
  if (v == null || typeof v !== "object") return false;
  const x = (v as L10n<unknown>)[locale];
  return typeof x === "string" ? x.length > 0 : Array.isArray(x) ? x.length > 0 : false;
}

export function fmt(s: string, vars: Record<string, string | number>) {
  return s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}

export function fmtDate(d: Date | string | null | undefined, locale: Locale) {
  if (!d) return "";
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleDateString(LOCALE_META[locale].intl, { year: "numeric", month: "short", day: "numeric" });
}

export function fmtNum(n: number, locale: Locale) {
  return n.toLocaleString(LOCALE_META[locale].intl);
}

/** "A, B, C" (or "A、B、C" in Chinese and Japanese) for short lists inside a sentence. */
export function listJoin(items: string[], locale: Locale): string {
  return items.join(locale === "zh" || locale === "ja" ? "、" : locale === "ar" ? "، " : ", ");
}
