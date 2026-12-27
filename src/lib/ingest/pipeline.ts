// Automatic data entry:
//   discover (RSS / sitemap / URL list / user submissions)
//     -> queue (IngestJob, de-duplicated by domain key)
//     -> fetch official site (SSRF-safe)  -> extract (meta, icon, headings, links, text)
//     -> enrich with Claude (bilingual structured listing; heuristic fallback without a key)
//     -> quality score -> PUBLISHED (score >= AUTO_PUBLISH_SCORE) or PENDING for review, or REJECTED
//     -> push new URLs to IndexNow + Baidu
// Health check: re-fetch published tools weekly; 3 consecutive failures -> DEAD (page shows a retired notice with noindex and leaves the sitemap).
import type { IngestJob, ToolSource } from "@prisma/client";
import { prisma } from "../db";
import { ts } from "../i18n";
import { pushUrls, toolUrls } from "../indexing";
import { refreshToolPages } from "../revalidate";
import { domainKey, isNonLatinName, normalizeUrl, slugFromUrl, slugify } from "../url";
import { aiEnabled } from "../claude";
import { translateTool } from "./translate";
import { enrich, type Enriched } from "./enrich";
import { extract, type Extracted } from "./extract";
import { checkAlive, fetchPage } from "./fetch";

const AUTO_PUBLISH_SCORE = Number(process.env.AUTO_PUBLISH_SCORE || 75);

export type EnqueueResult = { ok: true; jobId: number; status: string } | { ok: false; reason: string; toolSlug?: string };

export async function enqueue(rawUrl: string, source: ToolSource, extra: { email?: string; note?: string; plan?: "free" | "fast"; userId?: number } = {}): Promise<EnqueueResult> {
  let url: string;
  try {
    url = normalizeUrl(rawUrl);
  } catch {
    return { ok: false, reason: "invalid_url" };
  }
  const domain = domainKey(url);
  const existing = await prisma.tool.findUnique({ where: { domain }, select: { slug: true } });
  if (existing) return { ok: false, reason: "already_listed", toolSlug: existing.slug };
  const open = await prisma.ingestJob.findFirst({ where: { domain, status: { in: ["QUEUED", "RUNNING", "NEEDS_REVIEW"] } } });
  if (open) {
    // the same site sent again as a paid verified listing: upgrade the waiting job instead of adding a second one
    if (extra.plan === "fast" && open.plan !== "fast")
      await prisma.ingestJob.update({ where: { id: open.id }, data: { plan: "fast", submitterEmail: extra.email ?? open.submitterEmail } });
    if (extra.userId && !open.userId) await prisma.ingestJob.update({ where: { id: open.id }, data: { userId: extra.userId } });
    return { ok: true, jobId: open.id, status: open.status };
  }
  const job = await prisma.ingestJob.create({ data: { url, domain, source, submitterEmail: extra.email, note: extra.note, plan: extra.plan ?? "free", userId: extra.userId } });
  return { ok: true, jobId: job.id, status: job.status };
}

export function qualityScore(e: Enriched, x: Extracted, httpStatus: number) {
  let s = 0;
  if (httpStatus >= 200 && httpStatus < 300) s += 20;
  if (x.url.startsWith("https://")) s += 5;
  if (e.isFunSite) s += 20;
  if (!e.unsafe) s += 10;
  s += Math.round(e.confidence * 25);
  if (x.description.length > 40) s += 5;
  if (x.icon) s += 3;
  if (x.ogImage) s += 2;
  if (e.tagline.en && e.tagline.zh) s += 5;
  if (e.moods.length) s += 5; // toys have little text, so text length says nothing here
  return Math.min(100, s);
}

/**
 * Free slug for a new tool. A non-Latin name that leaves nothing meaningful (中国色 -> "tool") uses the site's host instead; "Silk 丝绸" keeps "silk".
 */
export async function uniqueSlug(name: string, url?: string) {
  const own = slugify(name);
  const base = (url && isNonLatinName(name) && /^(?:tool|ai|app)?(?:-?\d+)*$/.test(own) && slugFromUrl(url)) || own;
  const taken = async (slug: string) =>
    (await prisma.tool.findUnique({ where: { slug }, select: { id: true } })) || (await prisma.toolRedirect.findUnique({ where: { fromSlug: slug }, select: { toolId: true } }));
  let slug = base;
  for (let i = 2; await taken(slug); i++) slug = `${base}-${i}`;
  return slug;
}

/** Error texts that mean the AI account is out of budget or credit (OpenRouter 402/403, Anthropic). */
const BUDGET_PATTERNS = ["budget", "余额不足", "credit balance", "insufficient credits", "quota"];
const isBudgetError = (msg: string) => BUDGET_PATTERNS.some((p) => msg.toLowerCase().includes(p.toLowerCase()));
export class AiBudgetError extends Error {}

/**
 * Process one queued job end to end. The job row records the outcome; the only error thrown is
 * AiBudgetError (the job is back in the queue), so the caller can stop instead of burning attempts.
 */
export async function processJob(job: IngestJob) {
  await prisma.ingestJob.update({ where: { id: job.id }, data: { status: "RUNNING", attempts: { increment: 1 }, error: null } });
  try {
    const page = await fetchPage(job.url);
    if (page.status >= 400 || !page.html) {
      return await prisma.ingestJob.update({ where: { id: job.id }, data: { status: "REJECTED", error: `HTTP ${page.status}` } });
    }
    // the final URL after redirects may belong to a tool we already list
    const finalDomain = domainKey(page.finalUrl);
    const dup = await prisma.tool.findUnique({ where: { domain: finalDomain }, select: { id: true } });
    if (dup) return await prisma.ingestJob.update({ where: { id: job.id }, data: { status: "DUPLICATE", toolId: dup.id } });

    const x = extract(page.html, page.finalUrl);
    const [cats, tags] = await Promise.all([prisma.category.findMany(), prisma.tag.findMany({ select: { id: true, slug: true } })]);
    const e = await enrich(x, cats.map((c) => ({ slug: c.slug, name: ts(c.name, "en") })), tags.map((t) => t.slug));
    const score = qualityScore(e, x, page.status);

    if (!e.isFunSite || e.unsafe) {
      return await prisma.ingestJob.update({
        where: { id: job.id },
        data: { status: "REJECTED", error: e.unsafe ? "unsafe" : "not a fun site", extracted: x as object, enriched: e as object },
      });
    }

    const ai = await aiEnabled();
    const publish = ai && score >= AUTO_PUBLISH_SCORE;
    const now = new Date();
    const tool = await prisma.tool.create({
      data: {
        slug: await uniqueSlug(e.name, page.finalUrl),
        name: e.name,
        url: normalizeUrl(page.finalUrl),
        domain: finalDomain,
        logoUrl: x.icon,
        imageUrl: x.ogImage,
        tagline: e.tagline,
        description: e.description,
        howto: e.howto.en || e.howto.zh ? e.howto : {},
        minutes: e.minutes,
        moods: [...new Set(e.moods)],
        sound: e.sound,
        warning: e.warning === "NONE" ? null : e.warning,
        textLang: e.textLang,
        signup: e.signup,
        categoryId: cats.find((c) => c.slug === e.category)!.id,
        tags: { create: tags.filter((t) => e.tags.includes(t.slug)).map((t) => ({ tagId: t.id })) },
        status: publish ? "PUBLISHED" : "PENDING",
        source: job.source,
        qualityScore: score,
        httpStatus: page.status,
        lastCheckedAt: now,
        lastVerifiedAt: now,
        publishedAt: publish ? now : null,
      },
    });
    await prisma.ingestJob.update({
      where: { id: job.id },
      data: { status: publish ? "DONE" : "NEEDS_REVIEW", toolId: tool.id, extracted: x as object, enriched: e as object },
    });
    if (ai) await translateTool(tool.id).catch((err) => console.error("[translate]", err));
    // the URL may have been requested before the tool existed (cached as 404): render it fresh
    refreshToolPages(tool.slug);
    if (publish) await pushUrls(toolUrls(tool.slug));
    return tool;
  } catch (err) {
    const msg = (err as Error).message?.slice(0, 500) || "error";
    // out of AI budget/credit: back to the queue without using up an attempt; runQueue stops the batch
    if (isBudgetError(msg)) {
      await prisma.ingestJob.update({ where: { id: job.id }, data: { status: "QUEUED", attempts: job.attempts, error: msg } });
      throw new AiBudgetError(msg);
    }
    // security rejections (private network, odd port/protocol) are permanent; network errors are retried up to 3 times
    const permanent = /private|Non-standard port|Only http/i.test(msg);
    await prisma.ingestJob.update({ where: { id: job.id }, data: { status: permanent ? "REJECTED" : job.attempts + 1 >= 3 ? "FAILED" : "QUEUED", error: msg } });
    return null;
  }
}

/**
 * Run up to `limit` queued jobs with small concurrency. Safe to call while another run is still going
 * (a request that outlived its proxy timeout, or an overlapping cron call): each job is claimed with a
 * QUEUED → RUNNING update before it is processed, and a job another run already claimed is skipped.
 */
export async function runQueue(limit = 10, concurrency = 3) {
  // jobs left RUNNING by a crashed or restarted server go back to the queue after 20 minutes
  await prisma.ingestJob.updateMany({ where: { status: "RUNNING", updatedAt: { lt: new Date(Date.now() - 20 * 60_000) } }, data: { status: "QUEUED" } });
  // jobs that only failed because the AI budget ran out get another chance (attempts reset)
  await prisma.ingestJob.updateMany({
    where: { status: "FAILED", OR: BUDGET_PATTERNS.map((p) => ({ error: { contains: p, mode: "insensitive" as const } })) },
    data: { status: "QUEUED", attempts: 0 },
  });
  // paid verified listings first ("fast" sorts before "free"); free submissions wait the delay set in Admin → 付费收录
  const money = ((await prisma.setting.findUnique({ where: { key: "monetization" } }))?.value ?? {}) as { freeDelayDays?: number };
  const delayDays = Math.max(0, Number(money.freeDelayDays) || 0);
  const jobs = await prisma.ingestJob.findMany({
    where: {
      status: "QUEUED",
      ...(delayDays ? { OR: [{ plan: "fast" }, { source: { not: "SUBMIT" } }, { createdAt: { lte: new Date(Date.now() - delayDays * 86_400_000) } }] } : {}),
    },
    orderBy: [{ plan: "asc" }, { createdAt: "asc" }],
    take: limit,
  });
  let budgetHit = false;
  const claim = async (j: IngestJob) => {
    if (budgetHit) return;
    const { count } = await prisma.ingestJob.updateMany({ where: { id: j.id, status: "QUEUED" }, data: { status: "RUNNING" } });
    if (!count) return;
    try {
      await processJob(j);
    } catch (e) {
      if (e instanceof AiBudgetError) budgetHit = true;
      else throw e;
    }
  };
  for (let i = 0; i < jobs.length && !budgetHit; i += concurrency) {
    await Promise.all(jobs.slice(i, i + concurrency).map(claim));
  }
  const after = await prisma.ingestJob.findMany({ where: { id: { in: jobs.map((j) => j.id) } }, select: { id: true, url: true, status: true, error: true } });
  return after;
}

/** Pull candidate URLs from enabled sources (RSS/Atom item links, sitemap <loc>s, plain URL lists). */
export async function discover(maxPerSource = 30) {
  const sources = await prisma.ingestSource.findMany({ where: { enabled: true } });
  const report: { source: string; found: number; queued: number; error?: string }[] = [];
  for (const s of sources) {
    try {
      const res = await fetchPage(s.url, 20000);
      const body = res.html;
      let urls: string[] = [];
      if (s.type === "RSS") {
        urls = [...body.matchAll(/<link>([^<]+)<\/link>|<link[^>]+href="([^"]+)"/g)].map((m) => (m[1] || m[2]).trim());
        // skip links back to the feed's own site (and Hacker News itself for hnrss.org feeds)
        const own = [new URL(s.url).hostname, "news.ycombinator.com"];
        urls = urls.filter((u) => !own.some((h) => u.includes(h)));
      } else if (s.type === "SITEMAP") {
        urls = [...body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim());
      } else {
        urls = body.split(/\s+/).filter((u) => /^https?:\/\//.test(u));
      }
      let queued = 0;
      for (const u of [...new Set(urls)].slice(0, maxPerSource)) {
        const r = await enqueue(u, "CRAWL");
        if (r.ok && r.status === "QUEUED") queued++;
      }
      await prisma.ingestSource.update({ where: { id: s.id }, data: { lastRunAt: new Date(), lastFound: queued } });
      report.push({ source: s.name, found: urls.length, queued });
    } catch (e) {
      report.push({ source: s.name, found: 0, queued: 0, error: (e as Error).message });
    }
  }
  return report;
}

/** Re-check published tools not checked in 7 days. 3 consecutive failures retire the tool. */
export async function healthCheck(limit = 100) {
  const weekAgo = new Date(Date.now() - 7 * 864e5);
  const tools = await prisma.tool.findMany({
    where: { status: "PUBLISHED", OR: [{ lastCheckedAt: null }, { lastCheckedAt: { lt: weekAgo } }] },
    orderBy: { lastCheckedAt: { sort: "asc", nulls: "first" } },
    take: limit,
    select: { id: true, slug: true, url: true, failCount: true },
  });
  const result = { checked: 0, failed: 0, retired: [] as string[] };
  for (let i = 0; i < tools.length; i += 5) {
    await Promise.all(
      tools.slice(i, i + 5).map(async (t) => {
        const status = await checkAlive(t.url);
        const ok = status > 0 && status < 400 ? true : status === 401 || status === 403; // bot-blocked sites are alive
        const failCount = ok ? 0 : t.failCount + 1;
        const dead = failCount >= 3;
        await prisma.tool.update({ where: { id: t.id }, data: { httpStatus: status, failCount, lastCheckedAt: new Date(), ...(dead ? { status: "DEAD" } : {}) } });
        result.checked++;
        if (!ok) result.failed++;
        if (dead) result.retired.push(t.slug);
      }),
    );
  }
  if (result.retired.length) await pushUrls(result.retired.flatMap((s) => toolUrls(s))); // let engines recrawl and drop them
  return result;
}
