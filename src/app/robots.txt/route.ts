import { text } from "@/lib/http";
import { SITE_URL } from "@/lib/site";

// No crawl-delay (Toolify sets 5s, which slows Bing/Yandex). AI crawlers are explicitly welcome:
// being cited by ChatGPT, Claude, Perplexity, Gemini, Doubao etc. is the point of GEO.
const AI_BOTS = [
  "GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-User", "Claude-SearchBot",
  "PerplexityBot", "Perplexity-User", "Google-Extended", "Applebot-Extended", "Bytespider", "CCBot", "meta-externalagent",
];

export function GET() {
  const general = ["User-agent: *", "Allow: /", "Disallow: /api/", "Disallow: /admin", "Disallow: /*/search", "Disallow: /*?*sort=", "Disallow: /*?*t=", "Disallow: /*?*mood=", "Disallow: /*?*quiet=", "Disallow: /*?*easy="];
  const ai = [
    ...AI_BOTS.map((b) => `User-agent: ${b}`),
    "Allow: /",
    "Allow: /llms.txt",
    "Allow: /llms-full.txt",
    "Allow: /api/v1/",
    "Allow: /api/md/",
    "Disallow: /admin",
    "Disallow: /api/ads/",
    "Disallow: /api/track/",
    "Disallow: /api/random",
    "Disallow: /api/hp/",
  ];
  return text([...general, "", ...ai, "", `Sitemap: ${SITE_URL}/sitemap.xml`, ""].join("\n"), "text/plain; charset=utf-8", 86400);
}
