import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Browser check: a page with a small sum only JavaScript can do. A real browser solves it in about a second,
 * stores the answer in a cookie and reloads; clients that only copy a browser's headers get no further.
 * Nothing is stored on the server. The key lives as long as the process, so a deploy makes old answers invalid.
 */
const g = globalThis as typeof globalThis & { __odChallengeKey?: Buffer };
const KEY = (g.__odChallengeKey ??= randomBytes(32));
export const PASS_COOKIE = "od_pass";
const BITS = 14; // about 16,000 hashes
const VALID_MS = 86_400_000;

const sign = (ts: string, who: string) => createHmac("sha256", KEY).update(`${ts}|${who}`).digest("hex").slice(0, 32);

export function hasPass(cookie: string | null, who: string) {
  const m = cookie?.match(/(?:^|;\s*)od_pass=(\d{13})\.([0-9a-f]{32})\.(\d{1,9})(?:;|$)/);
  if (!m) return false;
  const [, ts, sig, n] = m;
  const age = Date.now() - Number(ts);
  if (age < 0 || age > VALID_MS || !timingSafeEqual(Buffer.from(sig), Buffer.from(sign(ts, who)))) return false;
  return createHash("sha256").update(`${ts}.${sig}.${n}`).digest().readUInt32BE(0) >>> (32 - BITS) === 0;
}

export function challengePage(who: string) {
  const ts = String(Date.now());
  const seed = `${ts}.${sign(ts, who)}`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>opendirs fun</title></head><body style="font:16px/1.7 system-ui,sans-serif;max-width:560px;margin:15vh auto;padding:0 20px;color:#333"><h1 style="font-size:20px">opendirs fun</h1><p id="m">正在确认你使用的是浏览器，约一秒后自动继续。<br>Checking your browser. This page continues by itself in about a second.</p><noscript><p>请开启 JavaScript 后刷新。<br>Please turn on JavaScript and reload.</p></noscript><script>
(async()=>{const s="${seed}",m=document.getElementById("m"),e=new TextEncoder();
const fail=()=>{m.innerHTML="无法完成确认，请开启 Cookie 后刷新，或换一个浏览器。<br>The check did not work. Please allow cookies and reload, or use another browser."};
if(navigator.webdriver||!window.crypto||!crypto.subtle)return fail();
for(let n=0;;n+=256){const r=await Promise.all(Array.from({length:256},(_,i)=>crypto.subtle.digest("SHA-256",e.encode(s+"."+(n+i)))));
const k=r.findIndex(b=>new DataView(b).getUint32(0)>>>${32 - BITS}===0);
if(k>=0){const c="${PASS_COOKIE}="+s+"."+(n+k);document.cookie=c+"; path=/; max-age=86400; samesite=lax"+(location.protocol==="https:"?"; secure":"");
if(!document.cookie.includes(c))return fail();return location.reload()}}})();
</script></body></html>`;
}
