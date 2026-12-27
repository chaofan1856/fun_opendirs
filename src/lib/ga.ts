// Google Analytics 4: the tracking ID for the site, and a simple visit report for the admin through the
// Google Analytics Data API, authenticated as a service account (JSON key pasted in Admin → 访问统计).
// The key never leaves the server; tokens are signed locally with node:crypto (no extra dependency).
import "server-only";
import { createSign } from "node:crypto";
import { prisma } from "./db";

export type AnalyticsSetting = {
  /** GA4 measurement ID, e.g. G-ABC123XYZ: adds the tracking code to every page */
  gaId?: string;
  /** GA4 property ID (numbers only), used to read reports */
  propertyId?: string;
  /** service-account JSON key (contains a private key) */
  serviceAccount?: string;
};

type ServiceAccount = { client_email: string; private_key: string };

export async function getAnalyticsSetting(): Promise<AnalyticsSetting> {
  const row = await prisma.setting.findUnique({ where: { key: "analytics" } }).catch(() => null);
  return (row?.value ?? {}) as AnalyticsSetting;
}

/** The measurement ID to put on the site (admin value, then NEXT_PUBLIC_GA_ID). */
export async function getGaId() {
  const s = await getAnalyticsSetting();
  return s.gaId || process.env.NEXT_PUBLIC_GA_ID || "";
}

/** "properties/123456789", " 123 456 789 " → "123456789" */
export function normalizePropertyId(raw: string) {
  return String(raw ?? "").trim().replace(/^properties\//i, "").replace(/\s+/g, "");
}

export function parseServiceAccount(raw: string): ServiceAccount {
  let j: Partial<ServiceAccount> & { type?: string };
  try {
    j = JSON.parse(raw.trim());
  } catch {
    throw new Error("服务账号密钥不是有效的 JSON，请粘贴下载的 .json 文件的全部内容（从 { 到 }）");
  }
  if (j.type && j.type !== "service_account") throw new Error("这个 JSON 不是服务账号密钥（type 应为 service_account）");
  if (!j.client_email || !j.private_key?.includes("PRIVATE KEY")) throw new Error("JSON 里缺少 client_email 或 private_key，请重新下载服务账号密钥");
  // a key copied through some editors arrives with a literal "\n" instead of line breaks
  return { client_email: j.client_email.trim(), private_key: j.private_key.replace(/\\n/g, "\n") };
}

/** Plain-language reason for a network failure reaching Google. */
function networkError(e: unknown, host: string) {
  const err = e as Error & { cause?: { code?: string } };
  const why = err.name === "TimeoutError" ? "连接超时" : err.cause?.code || err.message;
  return new Error(
    `服务器连不上 ${host}（${why}）。如果网站服务器在中国大陆，访问 Google 会被拦截，需要换海外服务器或给服务器配置代理。统计代码不受影响，数据仍可以在 Google Analytics 网站上查看。`,
  );
}

// ---------------------------------------------------------------- auth

let tokenCache: { email: string; token: string; exp: number } | null = null;

async function accessToken(sa: ServiceAccount) {
  if (tokenCache && tokenCache.email === sa.client_email && tokenCache.exp - 60 > Date.now() / 1000) return tokenCache.token;
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
    iss: sa.client_email,
    scope: "https://www.googleapis.com/auth/analytics.readonly",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  })}`;
  let signature: string;
  try {
    signature = createSign("RSA-SHA256").update(unsigned).sign(sa.private_key, "base64url");
  } catch {
    throw new Error("服务账号密钥里的 private_key 无法使用，请重新下载 JSON 密钥并完整粘贴");
  }
  let res: Response;
  try {
    res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${signature}` }),
      signal: AbortSignal.timeout(15000),
    });
  } catch (e) {
    throw networkError(e, "oauth2.googleapis.com");
  }
  const j = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error_description?: string; error?: string };
  if (!res.ok || !j.access_token) {
    const raw = j.error_description || j.error || String(res.status);
    const hint = /iat|exp|short-lived/i.test(raw)
      ? "服务器时间不准，请校准服务器时间"
      : /signature|invalid_grant|not found|deleted|disabled/i.test(raw)
        ? "密钥无效或已在 Google Cloud 里被删除/停用，请重新创建 JSON 密钥"
        : "请检查服务账号密钥";
    throw new Error(`Google 登录失败：${hint}。原始信息：${raw}`);
  }
  tokenCache = { email: sa.client_email, token: j.access_token, exp: now + (j.expires_in ?? 3600) };
  return j.access_token;
}

type Row = { dimensionValues?: { value: string }[]; metricValues?: { value: string }[] };

async function runReport(sa: ServiceAccount, propertyId: string, body: object): Promise<Row[]> {
  const token = await accessToken(sa);
  let res: Response;
  try {
    res = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${propertyId}:runReport`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
  } catch (e) {
    throw networkError(e, "analyticsdata.googleapis.com");
  }
  const j = (await res.json().catch(() => ({}))) as { rows?: Row[]; error?: { message?: string; status?: string } };
  if (!res.ok) {
    const raw = j.error?.message || String(res.status);
    const status = j.error?.status ?? "";
    let hint = "Google Analytics 返回错误";
    if (/SERVICE_DISABLED|has not been used|is disabled/i.test(`${raw} ${status}`))
      hint = "服务账号所在的 Google Cloud 项目还没有启用「Google Analytics Data API」，启用后等几分钟再试";
    else if (res.status === 403)
      hint = `服务账号没有这个媒体资源的权限：在 GA → 管理 → 媒体资源访问权限管理里，把 ${sa.client_email} 加为「查看者」`;
    else if (res.status === 404 || /property/i.test(raw))
      hint = "媒体资源 ID 不正确：在 GA → 管理 → 媒体资源设置里复制纯数字的「媒体资源 ID」（不是 G- 开头的衡量 ID）";
    else if (res.status === 429) hint = "Google Analytics 接口配额暂时用完，过一会儿再刷新";
    throw new Error(`${hint}。原始信息：${raw}`);
  }
  return j.rows ?? [];
}

// ---------------------------------------------------------------- report

const num = (r: Row | undefined, i: number) => Number(r?.metricValues?.[i]?.value ?? 0);
const dim = (r: Row, i: number) => r.dimensionValues?.[i]?.value ?? "";

export type VisitReport = {
  days: number;
  totals: { users: number; newUsers: number; sessions: number; views: number };
  daily: { date: string; users: number; views: number }[];
  pages: { path: string; title: string; views: number }[];
  countries: { code: string; name: string; users: number }[];
  generatedAt: string;
};

const cache = new Map<string, { at: number; data: VisitReport }>();

/** Visit report for the last `days` days: totals, a daily trend, top pages and top countries. Cached 10 minutes. */
export async function visitReport(days: number): Promise<VisitReport> {
  const s = await getAnalyticsSetting();
  const propertyId = normalizePropertyId(s.propertyId ?? "");
  if (!propertyId || !s.serviceAccount) throw new Error("还没有填写媒体资源 ID 和服务账号密钥");
  if (!/^\d+$/.test(propertyId)) throw new Error("媒体资源 ID 应该是一串纯数字（GA → 管理 → 媒体资源设置），不是 G- 开头的衡量 ID");
  const sa = parseServiceAccount(s.serviceAccount);
  const key = `${propertyId}:${days}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.data;

  const dateRanges = [{ startDate: `${days - 1}daysAgo`, endDate: "today" }];
  const m = (...names: string[]) => names.map((name) => ({ name }));
  const run = (body: object) => runReport(sa, propertyId, { dateRanges, ...body });

  // totals first: if the setup is wrong it fails once, with one clear message
  const totals = await run({ metrics: m("activeUsers", "newUsers", "sessions", "screenPageViews") });
  const [daily, pages, countries] = await Promise.all([
    run({ dimensions: [{ name: "date" }], metrics: m("activeUsers", "screenPageViews"), limit: 400 }).catch(() => [] as Row[]),
    run({ dimensions: [{ name: "pagePath" }, { name: "pageTitle" }], metrics: m("screenPageViews"), orderBys: [{ metric: { metricName: "screenPageViews" }, desc: true }], limit: 15 }).catch(() => [] as Row[]),
    run({ dimensions: [{ name: "countryId" }, { name: "country" }], metrics: m("activeUsers"), orderBys: [{ metric: { metricName: "activeUsers" }, desc: true }], limit: 10 }).catch(() => [] as Row[]),
  ]);

  // one point per day (zero where GA has no row) so the trend line is continuous
  const byDate = new Map(daily.map((r) => [dim(r, 0), r]));
  const series: VisitReport["daily"] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * 864e5);
    const k = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`;
    const r = byDate.get(k);
    series.push({ date: `${k.slice(0, 4)}-${k.slice(4, 6)}-${k.slice(6)}`, users: num(r, 0), views: num(r, 1) });
  }

  const t = totals[0];
  const data: VisitReport = {
    days,
    totals: { users: num(t, 0), newUsers: num(t, 1), sessions: num(t, 2), views: num(t, 3) },
    daily: series,
    pages: pages.map((r) => ({ path: dim(r, 0), title: dim(r, 1), views: num(r, 0) })),
    countries: countries.map((r) => ({ code: dim(r, 0), name: dim(r, 1), users: num(r, 0) })),
    generatedAt: new Date().toISOString(),
  };
  cache.set(key, { at: Date.now(), data });
  return data;
}

export function clearVisitCache() {
  cache.clear();
  tokenCache = null;
}
