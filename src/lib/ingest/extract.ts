import * as cheerio from "cheerio";

export type Extracted = {
  url: string;
  title: string;
  description: string;
  ogTitle: string;
  ogImage: string | null;
  icon: string | null;
  lang: string;
  headings: string[];
  text: string; // visible text, trimmed
  links: { pricing?: string; docs?: string; api?: string; github?: string; appStore?: string; playStore?: string; chromeStore?: string };
  signals: { mentionsApi: boolean; mentionsOpenSource: boolean; hasChinese: boolean; mentionsFree: boolean };
};

export function extract(html: string, baseUrl: string): Extracted {
  const $ = cheerio.load(html);
  const abs = (href?: string | null) => {
    if (!href) return null;
    try {
      return new URL(href, baseUrl).toString();
    } catch {
      return null;
    }
  };
  const meta = (sel: string) => $(sel).attr("content")?.trim() || "";

  const icon =
    abs($('link[rel="apple-touch-icon"]').attr("href")) ||
    abs($('link[rel="icon"][sizes]').last().attr("href")) ||
    abs($('link[rel~="icon"]').first().attr("href")) ||
    abs("/favicon.ico");

  const links: Extracted["links"] = {};
  $("a[href]").each((_, a) => {
    const href = abs($(a).attr("href"));
    if (!href) return;
    const label = ($(a).text() + " " + href).toLowerCase();
    if (!links.pricing && /pricing|price|plans|定价|价格|套餐/.test(label)) links.pricing = href;
    if (!links.docs && /docs|documentation|文档/.test(label)) links.docs = href;
    if (!links.api && /\bapi\b|developer|开发者|开放平台/.test(label)) links.api = href;
    if (!links.github && /github\.com\/[^/]+\/[^/]+/.test(href)) links.github = href;
    if (!links.appStore && /apps\.apple\.com/.test(href)) links.appStore = href;
    if (!links.playStore && /play\.google\.com/.test(href)) links.playStore = href;
    if (!links.chromeStore && /chromewebstore\.google\.com|chrome\.google\.com\/webstore/.test(href)) links.chromeStore = href;
  });

  $("script, style, noscript, svg, iframe, template").remove();
  const headings = $("h1, h2, h3")
    .map((_, h) => $(h).text().replace(/\s+/g, " ").trim())
    .get()
    .filter((s) => s.length > 2 && s.length < 160)
    .slice(0, 25);
  const text = $("body").text().replace(/\s+/g, " ").trim().slice(0, 12000);
  const lower = text.toLowerCase();

  return {
    url: baseUrl,
    title: $("title").first().text().trim().slice(0, 200),
    description: (meta('meta[name="description"]') || meta('meta[property="og:description"]')).slice(0, 500),
    ogTitle: meta('meta[property="og:title"]'),
    ogImage: abs(meta('meta[property="og:image"]') || meta('meta[name="twitter:image"]')),
    icon,
    lang: $("html").attr("lang") || "",
    headings,
    text,
    links,
    signals: {
      mentionsApi: /\bapi\b|开放平台|接口/.test(lower) || Boolean(links.api),
      mentionsOpenSource: /open[- ]source|开源/.test(lower) || Boolean(links.github),
      hasChinese: /[一-鿿]{20,}/.test(text) || /^zh/i.test($("html").attr("lang") || ""),
      mentionsFree: /\bfree\b|免费/.test(lower),
    },
  };
}
