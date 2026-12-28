import { Resolver } from "node:dns/promises";
import { isIP } from "node:net";

/**
 * Tells real search engine crawlers from scrapers that merely copy their User-Agent, the way the search engines
 * document it: the IP's reverse DNS name must belong to the engine, and that name must resolve back to the IP.
 * Only crawlers whose operators document this are listed; the others stay "claimed" (see shield.ts).
 */
const OPERATORS: { ua: RegExp; hosts: string[] }[] = [
  // not googleusercontent.com as a whole: rented Google Cloud servers use names under it too
  { ua: /googlebot|google-inspectiontool|googleother|storebot-google|adsbot-google|mediapartners-google|apis-google|feedfetcher-google/i, hosts: [".googlebot.com", ".google.com", ".gae.googleusercontent.com"] },
  { ua: /bingbot|adidxbot|bingpreview|msnbot/i, hosts: [".search.msn.com"] },
  { ua: /baiduspider/i, hosts: [".baidu.com", ".baidu.jp"] },
  { ua: /yandex/i, hosts: [".yandex.ru", ".yandex.net", ".yandex.com"] },
  { ua: /applebot/i, hosts: [".applebot.apple.com"] },
  { ua: /seznambot/i, hosts: [".seznam.cz"] },
  { ua: /yeti|naverbot/i, hosts: [".naver.com"] },
];

export type CrawlerCheck = "real" | "fake" | "unknown";

const resolver = new Resolver({ timeout: 2000, tries: 2 });
const done = new Map<string, { result: CrawlerCheck; until: number }>();
const running = new Map<string, Promise<CrawlerCheck>>();
let dnsOk: { ok: boolean; until: number } | null = null;

const missing = (e: unknown) => ["ENOTFOUND", "ENODATA"].includes((e as { code?: string }).code ?? "");

/** A server whose DNS cannot answer reverse lookups must never turn real crawlers away: test it on a known Googlebot IP. */
async function reverseDnsWorks() {
  if (dnsOk && dnsOk.until > Date.now()) return dnsOk.ok;
  const ok = await resolver.reverse("66.249.66.1").then((n) => n.some((x) => x.endsWith(".googlebot.com")), () => false);
  dnsOk = { ok, until: Date.now() + (ok ? 3_600_000 : 300_000) };
  return ok;
}

async function lookup(ip: string, hosts: string[]): Promise<CrawlerCheck> {
  if (!(await reverseDnsWorks())) return "unknown";
  let names: string[];
  try {
    names = await resolver.reverse(ip);
  } catch (e) {
    return missing(e) ? "fake" : "unknown";
  }
  const mine = names.map((n) => n.toLowerCase().replace(/\.$/, "")).filter((n) => hosts.some((h) => n.endsWith(h)));
  if (!mine.length) return "fake";
  const v6 = isIP(ip) === 6;
  const canon = (x: string) => (v6 ? new URL(`http://[${x}]`).hostname : x);
  for (const n of mine) {
    try {
      const back = v6 ? await resolver.resolve6(n) : await resolver.resolve4(n);
      if (back.some((x) => canon(x) === canon(ip))) return "real";
    } catch (e) {
      if (!missing(e)) return "unknown";
    }
  }
  return "fake";
}

/** "claimed" when the operator publishes no DNS check. The first lookup takes some milliseconds, then it is cached. */
export async function verifyCrawler(ua: string, ip: string): Promise<CrawlerCheck | "claimed"> {
  const op = OPERATORS.find((o) => o.ua.test(ua));
  if (!op || !isIP(ip)) return "claimed";
  const key = `${op.hosts[0]} ${ip}`;
  const hit = done.get(key);
  if (hit && hit.until > Date.now()) return hit.result;
  let p = running.get(key);
  if (!p) {
    p = lookup(ip, op.hosts)
      .catch(() => "unknown" as const)
      .then((result) => {
        if (done.size > 20000) done.clear();
        done.set(key, { result, until: Date.now() + (result === "unknown" ? 600_000 : 86_400_000) });
        running.delete(key);
        return result;
      });
    running.set(key, p);
  }
  return p;
}
