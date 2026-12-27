// The one site-wide ad placement and the demo campaign that advertises the ad slot itself.
// Used by prisma/seed.ts.
import type { PrismaClient } from "@prisma/client";

export const SPONSOR_KEY = "site_sponsor";

export const sponsorPlacement = {
  key: SPONSOR_KEY,
  name: "Site-wide sponsor bar",
  kind: "BANNER" as const,
  maxSlots: 1,
  priceNote: {"en":"Price on request","zh":"价格请咨询","es":"Precio a consultar","hi":"कीमत के लिए पूछें","ar":"السعر عند الطلب","fr":"Prix sur demande","bn":"দামের জন্য যোগাযোগ করুন","pt":"Preço sob consulta","ru":"Цена по запросу","id":"Harga sesuai permintaan","ja":"料金はお問い合わせください","ko":"가격 문의","vi":"Liên hệ để biết giá"},
};

/** Demo ad: "Sponsored by opendirs fun", links to /{lang}/advertise. Advertisers' campaigns rotate with it by weight. */
export const demoAd = {
  title: "opendirs fun · advertise here",
  description: "Demo ad that promotes the sponsor slot itself.",
  advertiser: "opendirs fun",
  targetUrl: "/advertise",
  imageUrl: "/icon.svg",
  weight: 1,
  headline: {
    en: "Advertise on opendirs fun",
    zh: "在 opendirs fun 投放广告",
    es: "Anúnciate en opendirs fun",
    hi: "opendirs fun पर विज्ञापन दें",
    ar: "أعلن على opendirs fun",
    fr: "Annoncez sur opendirs fun",
    bn: "opendirs fun-এ বিজ্ঞাপন দিন",
    pt: "Anuncie no opendirs fun",
    ru: "Реклама на opendirs fun",
    id: "Beriklan di opendirs fun",
    ja: "opendirs fun に広告を掲載",
    ko: "opendirs fun에 광고하기",
    vi: "Quảng cáo trên opendirs fun",
  },
  body: {
    "en": "Your message, seen by curious people on every page and in 13 languages.",
    "zh": "让正在找乐子的好奇用户看到你：全站展示，覆盖 13 种语言。",
    "es": "Tu mensaje ante gente curiosa, en todas las páginas y en 13 idiomas.",
    "hi": "आपका संदेश जिज्ञासु लोगों तक, हर पेज पर और 13 भाषाओं में।",
    "ar": "رسالتك أمام أشخاص فضوليين، في كل صفحة وبـ13 لغة.",
    "fr": "Votre message vu par des curieux, sur chaque page et en 13 langues.",
    "bn": "আপনার বার্তা কৌতূহলী মানুষের কাছে, প্রতিটি পাতায় ও ১৩টি ভাষায়।",
    "pt": "Sua mensagem para pessoas curiosas, em todas as páginas e em 13 idiomas.",
    "ru": "Ваше сообщение увидят любопытные люди — на каждой странице и на 13 языках.",
    "id": "Pesanmu dilihat orang-orang penasaran, di setiap halaman dan dalam 13 bahasa.",
    "ja": "好奇心旺盛な人たちに、全ページ・13 言語であなたのメッセージを届けます。",
    "ko": "호기심 많은 사람들에게 모든 페이지에서 13개 언어로 알리세요.",
    "vi": "Thông điệp của bạn đến với người tò mò, trên mọi trang và bằng 13 ngôn ngữ."
  },
  cta: {
    en: "See placements",
    zh: "了解投放",
    es: "Ver opciones",
    hi: "विकल्प देखें",
    ar: "اعرف التفاصيل",
    fr: "Voir l’offre",
    bn: "বিস্তারিত দেখুন",
    pt: "Ver opções",
    ru: "Подробнее",
    id: "Lihat penawaran",
    ja: "掲載について",
    ko: "광고 안내 보기",
    vi: "Xem chi tiết",
  },
};

/** Creates the sponsor placement and, unless it already exists, the demo ad. */
export async function seedSponsor(prisma: PrismaClient) {
  const placement = await prisma.adPlacement.upsert({ where: { key: SPONSOR_KEY }, update: {}, create: sponsorPlacement });
  if (!(await prisma.adCampaign.count({ where: { advertiser: demoAd.advertiser, targetUrl: demoAd.targetUrl } }))) {
    await prisma.adCampaign.create({
      data: { ...demoAd, placementId: placement.id, status: "ACTIVE", startAt: new Date(), endAt: new Date("2099-12-31T00:00:00Z") },
    });
  }
  return placement;
}
