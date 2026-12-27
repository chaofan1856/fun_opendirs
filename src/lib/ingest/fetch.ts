import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

export const BOT_UA = "Mozilla/5.0 (compatible; OpendirsBot/1.0; +https://fun.opendirs.com)";
const MAX_BYTES = 2_000_000;

/** Block requests to private/internal networks: submitted URLs are untrusted (SSRF protection). */
function isPrivateIp(ip: string) {
  if (ip.includes(":")) {
    const v = ip.toLowerCase();
    return v === "::1" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80") || v.startsWith("::ffff:127.") || v === "::";
  }
  const [a, b] = ip.split(".").map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

export async function assertPublicHost(url: string) {
  const u = new URL(url);
  if (!["http:", "https:"].includes(u.protocol)) throw new Error("Only http(s) URLs are allowed");
  if (u.port && !["80", "443"].includes(u.port)) throw new Error("Non-standard port");
  const host = u.hostname;
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) throw new Error("Private host");
  const ips = isIP(host) ? [host] : (await lookup(host, { all: true })).map((r) => r.address);
  if (!ips.length || ips.some(isPrivateIp)) throw new Error("Host resolves to a private address");
}

export type FetchResult = { finalUrl: string; status: number; html: string; contentType: string };

/** Fetch a page with redirects followed manually so every hop is checked against private networks. */
export async function fetchPage(url: string, timeoutMs = 15000): Promise<FetchResult> {
  let current = url;
  for (let hop = 0; hop < 5; hop++) {
    await assertPublicHost(current);
    const res = await fetch(current, {
      redirect: "manual",
      headers: { "User-Agent": BOT_UA, Accept: "text/html,application/xhtml+xml", "Accept-Language": "en,zh;q=0.8" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      current = new URL(res.headers.get("location")!, current).toString();
      continue;
    }
    const contentType = res.headers.get("content-type") || "";
    let html = "";
    if (contentType.includes("html") || contentType.includes("xml") || !contentType) {
      const reader = res.body?.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (reader) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.length;
        chunks.push(value);
        if (size > MAX_BYTES) {
          await reader.cancel();
          break;
        }
      }
      html = new TextDecoder().decode(Buffer.concat(chunks));
    }
    return { finalUrl: current, status: res.status, html, contentType };
  }
  throw new Error("Too many redirects");
}

/** Lightweight availability check for the health-check job. */
export async function checkAlive(url: string): Promise<number> {
  try {
    const r = await fetchPage(url, 12000);
    return r.status;
  } catch {
    return 0;
  }
}
