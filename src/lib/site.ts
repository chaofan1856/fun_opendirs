export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3800").replace(/\/$/, "");
export const SITE_NAME = process.env.NEXT_PUBLIC_SITE_NAME || "opendirs fun";
/** The sister site this one belongs to (AI tools). */
export const PARENT_URL = "https://opendirs.com";

/**
 * The 10 most spoken languages (English, Mandarin, Hindi, Spanish, Arabic, French, Bengali, Portuguese,
 * Russian, Indonesian) plus Japanese, Korean and Vietnamese.
 */
export const LOCALES = ["en", "zh", "es", "hi", "ar", "fr", "bn", "pt", "ru", "id", "ja", "ko", "vi"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";

export const LOCALE_META: Record<Locale, { name: string; english: string; hreflang: string; intl: string; og: string; dir: "ltr" | "rtl"; flag: string }> = {
  en: { name: "English", english: "English", hreflang: "en", intl: "en-US", og: "en_US", dir: "ltr", flag: "🇺🇸" },
  zh: { name: "简体中文", english: "Chinese (Simplified)", hreflang: "zh-CN", intl: "zh-CN", og: "zh_CN", dir: "ltr", flag: "🇨🇳" },
  es: { name: "Español", english: "Spanish", hreflang: "es", intl: "es-ES", og: "es_ES", dir: "ltr", flag: "🇪🇸" },
  hi: { name: "हिन्दी", english: "Hindi", hreflang: "hi", intl: "hi-IN", og: "hi_IN", dir: "ltr", flag: "🇮🇳" },
  ar: { name: "العربية", english: "Arabic", hreflang: "ar", intl: "ar", og: "ar_AR", dir: "rtl", flag: "🇸🇦" },
  fr: { name: "Français", english: "French", hreflang: "fr", intl: "fr-FR", og: "fr_FR", dir: "ltr", flag: "🇫🇷" },
  bn: { name: "বাংলা", english: "Bengali", hreflang: "bn", intl: "bn-BD", og: "bn_BD", dir: "ltr", flag: "🇧🇩" },
  pt: { name: "Português", english: "Portuguese", hreflang: "pt", intl: "pt-BR", og: "pt_BR", dir: "ltr", flag: "🇧🇷" },
  ru: { name: "Русский", english: "Russian", hreflang: "ru", intl: "ru-RU", og: "ru_RU", dir: "ltr", flag: "🇷🇺" },
  id: { name: "Bahasa Indonesia", english: "Indonesian", hreflang: "id", intl: "id-ID", og: "id_ID", dir: "ltr", flag: "🇮🇩" },
  ja: { name: "日本語", english: "Japanese", hreflang: "ja", intl: "ja-JP", og: "ja_JP", dir: "ltr", flag: "🇯🇵" },
  ko: { name: "한국어", english: "Korean", hreflang: "ko", intl: "ko-KR", og: "ko_KR", dir: "ltr", flag: "🇰🇷" },
  vi: { name: "Tiếng Việt", english: "Vietnamese", hreflang: "vi", intl: "vi-VN", og: "vi_VN", dir: "ltr", flag: "🇻🇳" },
};

export function isLocale(v: unknown): v is Locale {
  return typeof v === "string" && (LOCALES as readonly string[]).includes(v);
}

export function abs(path: string) {
  return SITE_URL + (path.startsWith("/") ? path : "/" + path);
}

export const PAGE_SIZE = 24;

/** Hidden footer link that only robots.txt-ignoring scrapers follow; opening it bans the IP (src/lib/shield.ts). */
export const HONEYPOT_PATH = "/api/hp/catalog-export";
