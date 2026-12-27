import "server-only";
import { cache } from "react";
import { prisma } from "./db";

export const CHANNEL_TYPES = ["email", "wechat", "telegram", "whatsapp", "phone", "link"] as const;
export type ChannelType = (typeof CHANNEL_TYPES)[number];
export type Channel = { type: ChannelType; value: string; label?: string };

/** Ad sales contact, edited in Admin → 站点设置. */
export type ContactSetting = {
  /** Main ad-sales contacts, shown first and largest on the submit-ad and advertise pages. */
  telegram?: string; // https://t.me/... (an @handle is normalised on save)
  email?: string;
  /** Other channels (WeChat, WhatsApp, phone, link). */
  channels: Channel[];
  /** Optional image (e.g. a WeChat QR code) shown beside the channels. */
  qrUrl?: string;
  /** Extra line under the channels, per locale ({ zh, en, ... }). */
  note?: Record<string, string>;
};

/** Official accounts (the "Follow us" panel, footer and Organization sameAs) and any other footer links. */
export type SocialSetting = { twitter?: string; telegram?: string; youtube?: string; links: { name: string; url: string }[] };

export type OfficialAccount = { key: "x" | "telegram" | "youtube"; name: string; url: string; handle: string };

/** "@name" from a profile URL such as https://x.com/name, https://t.me/name or https://www.youtube.com/@name. */
function handleOf(url: string) {
  try {
    const seg = new URL(url).pathname.split("/").filter(Boolean)[0] ?? "";
    return seg ? (seg.startsWith("@") ? seg : "@" + seg) : new URL(url).host;
  } catch {
    return url;
  }
}

/** The official media accounts in display order: X, Telegram, YouTube (only those filled in). */
export function officialAccounts(s: SocialSetting): OfficialAccount[] {
  const out: OfficialAccount[] = [];
  if (s.twitter) out.push({ key: "x", name: "X (Twitter)", url: s.twitter, handle: handleOf(s.twitter) });
  if (s.telegram) out.push({ key: "telegram", name: "Telegram", url: s.telegram, handle: handleOf(s.telegram) });
  if (s.youtube) out.push({ key: "youtube", name: "YouTube", url: s.youtube, handle: handleOf(s.youtube) });
  return out;
}

/** All social links for the footer: the official accounts, then the free-form list. */
export function socialLinks(s: SocialSetting): { name: string; url: string }[] {
  const official = officialAccounts(s);
  const urls = new Set(official.map((a) => a.url));
  return [...official.map((a) => ({ name: a.key === "x" ? "X" : a.name, url: a.url })), ...s.links.filter((l) => !urls.has(l.url))];
}

/** Pages whose FAQ block is edited in Admin → 常见问题. */
export const FAQ_PAGES = ["home"] as const;
export type FaqPage = (typeof FAQ_PAGES)[number];
export type FaqItem = { q: string; a: string };
/** Per page, per locale. A locale with no entries falls back to the built-in default text for that language. */
export type FaqSetting = Partial<Record<FaqPage, Record<string, FaqItem[]>>>;

/** The FAQ to show: the admin's list for this page and locale when there is one, otherwise the default. */
export function pageFaqs(s: FaqSetting, page: FaqPage, locale: string, defaults: FaqItem[]): FaqItem[] {
  const own = s[page]?.[locale]?.filter((f) => f.q && f.a);
  return own?.length ? own : defaults;
}

/** Admin → SEO 设置. Push keys are read by indexing.ts; verification and homepage meta by the layout/homepage. */
export type SeoSetting = {
  indexNowKey?: string;
  baiduToken?: string;
  baiduSite?: string;
  googleVerify?: string;
  bingVerify?: string;
  baiduVerify?: string;
  /** homepage <title> per locale; empty = "{site} - {tagline}" */
  title?: Record<string, string>;
  /** site description per locale (homepage and default meta description); empty = dictionary text */
  description?: Record<string, string>;
};

/**
 * Admin → 站点设置 → 付费收录. Payment is taken on an external checkout page (Stripe / Lemon Squeezy / Creem payment
 * link, or any page with payment instructions); an editor marks the submission paid in Admin → 自动录入.
 */
export type MonetizationSetting = {
  /** Show the paid "verified listing" option on the submit page. */
  fastEnabled?: boolean;
  /** Price as shown to visitors, e.g. "$49". */
  fastPrice?: string;
  /** Checkout link; "{job}" is replaced by the submission number so the payment can be matched. */
  fastPayUrl?: string;
  /** Free submissions wait this many days before they are processed (0 = right away). */
  freeDelayDays?: number;
};

/** Admin → 注册用户. */
export type MembersSetting = {
  /** Visitors without an account see only the first page of listings (default true; see gateOn in members.ts). */
  gate?: boolean;
};

type Settings = { contact: ContactSetting; social: SocialSetting; faq: FaqSetting; seo: SeoSetting; monetization: MonetizationSetting; members: MembersSetting };

const DEFAULTS: Settings = {
  contact: { email: process.env.ADVERTISE_EMAIL || undefined, channels: [] },
  social: { links: [] },
  faq: {},
  seo: {},
  monetization: {},
  members: {},
};

/** The verified-listing offer when it is switched on and has a price and a checkout link. */
export function fastTrackOffer(m: MonetizationSetting): { price: string; payUrl: string } | null {
  return m.fastEnabled && m.fastPrice && m.fastPayUrl ? { price: m.fastPrice, payUrl: m.fastPayUrl } : null;
}

export const getSetting = cache(async <K extends keyof Settings>(key: K): Promise<Settings[K]> => {
  const row = await prisma.setting.findUnique({ where: { key } }).catch(() => null);
  return { ...DEFAULTS[key], ...((row?.value as object) ?? {}) } as Settings[K];
});

export function channelHref(c: Channel): string | null {
  const v = c.value.trim();
  switch (c.type) {
    case "email":
      return `mailto:${v}`;
    case "phone":
      return `tel:${v.replace(/[^\d+]/g, "")}`;
    case "whatsapp":
      return `https://wa.me/${v.replace(/\D/g, "")}`;
    case "telegram":
      return /^https?:\/\//.test(v) ? v : `https://t.me/${v.replace(/^@/, "")}`;
    case "link":
      return /^https?:\/\//.test(v) ? v : null;
    default:
      return null; // WeChat ids have no web link
  }
}

/** Ad-sales contacts in display order: Telegram, email, then the other channels (deduplicated). */
export function adContacts(c: ContactSetting): Channel[] {
  const main: Channel[] = [];
  if (c.telegram) main.push({ type: "telegram", value: c.telegram });
  if (c.email) main.push({ type: "email", value: c.email });
  const seen = new Set(main.map((m) => m.type + ":" + m.value));
  return [...main, ...c.channels.filter((x) => !seen.has(x.type + ":" + x.value))];
}

/** "@name" for a Telegram URL, the address itself for anything else. */
export function channelDisplay(c: Channel): string {
  if (c.type === "telegram") {
    const m = c.value.match(/t\.me\/([^/?#]+)/i);
    return m ? "@" + m[1] : c.value.startsWith("@") ? c.value : "@" + c.value;
  }
  return c.value;
}
