import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { notFound } from "next/navigation";
import Script from "next/script";
import type { ReactNode } from "react";
import "../globals.css";
import Providers from "@/components/Providers";
import MobileTabBar from "@/components/MobileTabBar";
import SponsorBar from "@/components/SponsorBar";
import { getPlacement, getSponsorAds, SPONSOR_KEY } from "@/lib/ads";
import { listPosts } from "@/lib/blog";
import { getGaId } from "@/lib/ga";
import { SiteFooter, SiteHeader } from "@/components/SiteChrome";
import { getDict, ts } from "@/lib/i18n";
import { getHubs } from "@/lib/lists";
import { getCategories } from "@/lib/queries";
import { getSetting, officialAccounts, socialLinks } from "@/lib/settings";
import { LOCALES, LOCALE_META, SITE_NAME, SITE_URL, isLocale } from "@/lib/site";

const inter = Inter({ subsets: ["latin", "latin-ext", "vietnamese", "cyrillic"], variable: "--font-inter", display: "swap" });

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#ffffff" };

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const d = getDict(locale);
  // verification codes and the site description come from Admin → SEO 设置, with .env / dictionary fallbacks
  const seo = await getSetting("seo");
  const other: Record<string, string> = {};
  const baiduVerify = seo.baiduVerify || process.env.BAIDU_SITE_VERIFICATION;
  const bingVerify = seo.bingVerify || process.env.BING_SITE_VERIFICATION;
  if (baiduVerify) other["baidu-site-verification"] = baiduVerify;
  if (bingVerify) other["msvalidate.01"] = bingVerify;
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: seo.title?.[locale] || `${SITE_NAME} - ${d.siteTagline}`, template: `%s | ${SITE_NAME}` },
    description: seo.description?.[locale] || d.siteDescription,
    applicationName: SITE_NAME,
    verification: { google: seo.googleVerify || process.env.GOOGLE_SITE_VERIFICATION || undefined, other },
    alternates: { types: { "text/plain": "/llms.txt" } },
  };
}

export default async function LocaleLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const d = getDict(locale);
  const [cats, hubList, social, sponsorAds, gaId, blog, bar] = await Promise.all([getCategories(), getHubs(), getSetting("social"), getSponsorAds(locale), getGaId(), listPosts({ take: 1 }), getPlacement(SPONSOR_KEY)]);
  const hubs = hubList.filter((h) => h.showInNav).map((h) => ({ slug: h.slug, icon: h.icon, hue: h.hue, name: ts(h.name, locale), tagline: ts(h.tagline, locale) }));
  const adsense = process.env.NEXT_PUBLIC_ADSENSE_CLIENT;
  const meta = LOCALE_META[locale];
  return (
    <html lang={meta.hreflang} dir={meta.dir} className={inter.variable}>
      <body>
        <Providers locale={locale} dir={meta.dir}>
          <SiteHeader locale={locale} hubs={hubs} follow={officialAccounts(social)} />
          {bar?.enabled && (sponsorAds.length > 0 || bar.showEmpty) && <SponsorBar
            ads={sponsorAds}
            locale={locale}
            labels={{ sponsoredBy: d.sponsoredBy, advertise: d.advertise, advertiseHere: d.advertiseHere, advertiseHereSub: d.advertiseHereSub, cta: d.adCta }}
          />}
          <main>{children}</main>
          <SiteFooter locale={locale} hasBlog={blog.posts.length > 0} hubs={hubs} social={socialLinks(social)} categories={cats.filter((c) => c.count > 0).map((c) => ({ slug: c.slug, name: ts(c.name, locale) }))} />
          <MobileTabBar locale={locale} labels={{ home: d.home, browse: d.browse, roam: d.tabRoam, hubs: d.hubs, submit: d.submitMenu }} />
        </Providers>
        {/* Google Analytics 4 (ID set in Admin → 访问统计); page views on client-side navigation come from GA's enhanced measurement */}
        {/^G-[A-Z0-9]+$/.test(gaId) && (
          <>
            <Script src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`} strategy="afterInteractive" />
            <Script id="ga4" strategy="afterInteractive">
              {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${gaId}');`}
            </Script>
          </>
        )}
        {adsense && (
          <Script async strategy="lazyOnload" crossOrigin="anonymous" src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${adsense}`} />
        )}
      </body>
    </html>
  );
}
