// Newsletter: subscriptions (double opt-in), weekly digest picks, email rendering and batch sending.
// Every subscriber gets the newsletter in their own language (falling back to English).
import "server-only";
import { randomBytes } from "node:crypto";
import { prisma } from "./db";
import { fmt, getDict, ts } from "./i18n";
import { type MailConfig, getMailConfig, sendBatch, sendMail } from "./mail";
import { LOCALES, SITE_NAME, SITE_URL, isLocale, type Locale } from "./site";

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const newToken = () => randomBytes(24).toString("base64url");

// ---------------------------------------------------------------- subscriptions

/**
 * Adds (or re-activates) a subscriber. With double opt-in and mail configured, the subscriber stays PENDING and
 * gets a confirmation email; otherwise they are ACTIVE right away. Returns the resulting status.
 */
export async function subscribe(rawEmail: string, rawLocale: string, source: string): Promise<"PENDING" | "ACTIVE"> {
  const email = rawEmail.trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 200) throw new Error("invalid email");
  const locale: Locale = isLocale(rawLocale) ? rawLocale : "en";
  const cfg = await getMailConfig();
  const existing = await prisma.subscriber.findUnique({ where: { email } });
  if (existing?.status === "ACTIVE") {
    if (existing.locale !== locale) await prisma.subscriber.update({ where: { id: existing.id }, data: { locale } });
    return "ACTIVE";
  }
  const needConfirm = Boolean(cfg?.doubleOptIn);
  const status = needConfirm ? "PENDING" : "ACTIVE";
  const sub = existing
    ? await prisma.subscriber.update({
        where: { id: existing.id },
        data: { locale, status, source: existing.source ?? source, unsubscribedAt: null, ...(status === "ACTIVE" ? { confirmedAt: new Date() } : {}) },
      })
    : await prisma.subscriber.create({
        data: { email, locale, status, source, token: newToken(), ...(status === "ACTIVE" ? { confirmedAt: new Date() } : {}) },
      });
  if (needConfirm && cfg) await sendConfirmEmail(sub, cfg);
  return status;
}

async function sendConfirmEmail(sub: { email: string; locale: string; token: string }, cfg: MailConfig) {
  const l = (isLocale(sub.locale) ? sub.locale : "en") as Locale;
  const d = getDict(l);
  const link = `${SITE_URL}/${l}/newsletter/confirm?token=${sub.token}`;
  const body = `
    <p style="margin:0 0 20px;font-size:16px;line-height:1.6;color:#334155">${esc(d.mailConfirmBody)}</p>
    <p style="margin:0 0 24px"><a href="${link}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#4f46e5;color:#fff;font-weight:700;text-decoration:none">${esc(d.mailConfirmButton)}</a></p>
    <p style="margin:0;font-size:13px;color:#64748b">${esc(d.mailIgnore)}</p>`;
  await sendMail(
    {
      to: sub.email,
      subject: fmt(d.mailConfirmSubject, { site: SITE_NAME }),
      html: mailLayout(l, body, null),
      text: `${d.mailConfirmBody}\n\n${link}\n\n${d.mailIgnore}`,
    },
    cfg,
  );
}

export async function confirmSubscription(token: string) {
  const sub = await prisma.subscriber.findUnique({ where: { token } });
  if (!sub || sub.status === "UNSUBSCRIBED" || sub.status === "BOUNCED") return null;
  if (sub.status === "PENDING") await prisma.subscriber.update({ where: { id: sub.id }, data: { status: "ACTIVE", confirmedAt: new Date() } });
  return sub;
}

export async function findByToken(token: string) {
  return token ? prisma.subscriber.findUnique({ where: { token } }) : null;
}

export async function unsubscribe(token: string) {
  const sub = await prisma.subscriber.findUnique({ where: { token } });
  if (!sub) return false;
  if (sub.status !== "UNSUBSCRIBED") await prisma.subscriber.update({ where: { id: sub.id }, data: { status: "UNSUBSCRIBED", unsubscribedAt: new Date() } });
  return true;
}

// ---------------------------------------------------------------- weekly picks

/** Tools and posts for a weekly digest: new tools of the last 7 days (best first), topped up with popular ones. */
export async function weeklyPicks(days = 7, tools = 6, posts = 3) {
  const since = new Date(Date.now() - days * 864e5);
  const fresh = await prisma.tool.findMany({
    where: { status: "PUBLISHED", publishedAt: { gte: since } },
    orderBy: [{ qualityScore: "desc" }, { views: "desc" }],
    take: tools,
    select: { id: true },
  });
  const popular =
    fresh.length < tools
      ? await prisma.tool.findMany({
          where: { status: "PUBLISHED", id: { notIn: fresh.map((t) => t.id) } },
          orderBy: [{ featured: "desc" }, { views: "desc" }],
          take: tools - fresh.length,
          select: { id: true },
        })
      : [];
  const recentPosts = await prisma.post.findMany({
    where: { status: "PUBLISHED", publishedAt: { lte: new Date() } },
    orderBy: { publishedAt: "desc" },
    take: posts,
    select: { id: true, publishedAt: true },
  });
  return { toolIds: [...fresh, ...popular].map((t) => t.id), postIds: recentPosts.map((p) => p.id), newTools: fresh.length };
}

export async function createWeeklyDraft() {
  const p = await weeklyPicks();
  return prisma.newsletter.create({ data: { kind: "WEEKLY", toolIds: p.toolIds, postIds: p.postIds } });
}

// ---------------------------------------------------------------- rendering

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const abs = (u: string | null | undefined) => (!u ? "" : u.startsWith("http") ? u : `${SITE_URL}${u.startsWith("/") ? "" : "/"}${u}`);
const utm = (u: string, campaign: string) => `${u}${u.includes("?") ? "&" : "?"}utm_source=newsletter&utm_medium=email&utm_campaign=${campaign}`;
/** Replaced per recipient after rendering, so one render serves every subscriber of a language. */
const UNSUB = "%%UNSUBSCRIBE_URL%%";

export function mailLayout(l: Locale, inner: string, unsubUrl: string | null) {
  const d = getDict(l);
  const dir = l === "ar" ? "rtl" : "ltr";
  return `<!doctype html><html lang="${l}" dir="${dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f5fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,'PingFang SC','Microsoft YaHei',sans-serif;color:#0b1020">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5fb"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e6e8f0">
<tr><td style="padding:22px 28px;background:linear-gradient(120deg,#8b5cf6,#4f46e5 45%,#06b6d4);">
<a href="${utm(`${SITE_URL}/${l}`, "header")}" style="color:#ffffff;font-size:22px;font-weight:800;text-decoration:none;letter-spacing:-.01em">${esc(SITE_NAME)}</a></td></tr>
<tr><td style="padding:28px" dir="${dir}">${inner}</td></tr>
<tr><td style="padding:18px 28px;border-top:1px solid #eef0f6;font-size:12px;line-height:1.6;color:#94a3b8" dir="${dir}">
${esc(fmt(d.mailFooter, { site: SITE_NAME }))}${unsubUrl ? ` <a href="${unsubUrl}" style="color:#64748b">${esc(d.mailUnsubscribe)}</a>` : ""}
</td></tr></table></td></tr></table></body></html>`;
}

type Issue = { id: number; kind: "MANUAL" | "WEEKLY"; subject: unknown; intro: unknown; toolIds: number[]; postIds: number[] };

async function loadItems(issue: Issue) {
  const [tools, posts] = await Promise.all([
    prisma.tool.findMany({
      where: { id: { in: issue.toolIds }, status: "PUBLISHED" },
      select: { id: true, slug: true, name: true, logoUrl: true, tagline: true, category: { select: { name: true } } },
    }),
    prisma.post.findMany({ where: { id: { in: issue.postIds }, status: "PUBLISHED" }, select: { id: true, slug: true, title: true, excerpt: true } }),
  ]);
  const byOrder = <T extends { id: number }>(rows: T[], ids: number[]) => ids.map((id) => rows.find((r) => r.id === id)).filter(Boolean) as T[];
  return { tools: byOrder(tools, issue.toolIds), posts: byOrder(posts, issue.postIds) };
}

type MailTool = { slug: string; name: string; logoUrl: string | null; tagline: unknown; category: { name: unknown } };

/** One tool as a table row of an email. */
export function mailToolRow(t: MailTool, l: Locale, campaign: string) {
  const url = utm(`${SITE_URL}/${l}/sites/${t.slug}`, campaign);
  const logo = abs(t.logoUrl);
  return `<tr><td style="padding:12px 0;border-bottom:1px solid #f1f3f9">
<table role="presentation" cellpadding="0" cellspacing="0" width="100%"><tr>
<td width="52" valign="top">${logo ? `<img src="${logo}" width="40" height="40" alt="" style="display:block;border-radius:10px;border:1px solid #eef0f6">` : ""}</td>
<td valign="top"><a href="${url}" style="font-size:16px;font-weight:700;color:#0b1020;text-decoration:none">${esc(t.name)}</a>
<span style="font-size:12px;color:#94a3b8">&nbsp;· ${esc(ts(t.category.name, l))}</span>
<div style="font-size:14px;line-height:1.55;color:#475569;margin-top:2px">${esc(ts(t.tagline, l))}</div></td>
</tr></table></td></tr>`;
}

/** Subject, HTML and text of one issue in one language; the unsubscribe link is a placeholder. */
async function renderIssue(issue: Issue, l: Locale, items?: Awaited<ReturnType<typeof loadItems>>) {
  const d = getDict(l);
  const { tools, posts } = items ?? (await loadItems(issue));
  const campaign = `${issue.kind.toLowerCase()}-${issue.id}`;
  const subject = ts(issue.subject, l) || fmt(d.mailWeeklySubject, { site: SITE_NAME, n: tools.length });
  const intro = ts(issue.intro, l) || d.mailWeeklyIntro;

  const toolRows = tools.map((t) => mailToolRow(t, l, campaign)).join("");
  const postRows = posts
    .map((p) => {
      const url = utm(`${SITE_URL}/${l}/blog/${p.slug}`, campaign);
      return `<tr><td style="padding:12px 0;border-bottom:1px solid #f1f3f9">
<a href="${url}" style="font-size:16px;font-weight:700;color:#0b1020;text-decoration:none">${esc(ts(p.title, l))}</a>
<div style="font-size:14px;line-height:1.55;color:#475569;margin:4px 0 6px">${esc(ts(p.excerpt, l))}</div>
<a href="${url}" style="font-size:13px;font-weight:600;color:#4f46e5;text-decoration:none">${esc(d.mailReadMore)} →</a></td></tr>`;
    })
    .join("");
  const section = (title: string, rows: string) =>
    rows ? `<h2 style="margin:26px 0 4px;font-size:13px;letter-spacing:.06em;text-transform:uppercase;color:#4f46e5">${esc(title)}</h2><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>` : "";
  const inner = `<h1 style="margin:0 0 10px;font-size:22px;line-height:1.35">${esc(subject)}</h1>
<p style="margin:0;font-size:15px;line-height:1.7;color:#334155;white-space:pre-line">${esc(intro)}</p>
${section(d.mailToolsTitle, toolRows)}${section(d.mailPostsTitle, postRows)}`;

  const text = [
    subject,
    "",
    intro,
    ...(tools.length ? ["", `== ${d.mailToolsTitle} ==`, ...tools.map((t) => `- ${t.name}: ${ts(t.tagline, l)}\n  ${SITE_URL}/${l}/sites/${t.slug}`)] : []),
    ...(posts.length ? ["", `== ${d.mailPostsTitle} ==`, ...posts.map((p) => `- ${ts(p.title, l)}\n  ${SITE_URL}/${l}/blog/${p.slug}`)] : []),
    "",
    `${fmt(d.mailFooter, { site: SITE_NAME })} ${d.mailUnsubscribe}: ${UNSUB}`,
  ].join("\n");
  return { subject, html: mailLayout(l, inner, UNSUB), text };
}

/** Preview for the admin (unsubscribe link points nowhere). */
export async function previewIssue(id: number, locale: string) {
  const issue = await prisma.newsletter.findUniqueOrThrow({ where: { id } });
  const r = await renderIssue(issue, isLocale(locale) ? locale : "en");
  return { subject: r.subject, html: r.html.replaceAll(UNSUB, "#") };
}

export const unsubUrl = (l: string, token: string) => `${SITE_URL}/${l}/newsletter/unsubscribe?token=${token}`;
export const oneClickUrl = (token: string) => `${SITE_URL}/api/newsletter/unsubscribe?token=${token}`;

function personalise(r: { subject: string; html: string; text: string }, sub: { email: string; locale: string; token: string }) {
  const u = unsubUrl(sub.locale, sub.token);
  return {
    to: sub.email,
    subject: r.subject,
    html: r.html.replaceAll(UNSUB, u),
    text: r.text.replaceAll(UNSUB, u),
    // Gmail / Yahoo one-click unsubscribe (RFC 8058)
    headers: { "List-Unsubscribe": `<${oneClickUrl(sub.token)}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  };
}

// ---------------------------------------------------------------- sending

export async function sendTest(id: number, to: string, locale: string) {
  if (!EMAIL_RE.test(to)) throw new Error("测试邮箱格式不正确");
  const issue = await prisma.newsletter.findUniqueOrThrow({ where: { id } });
  const l = isLocale(locale) ? locale : "en";
  const r = await renderIssue(issue, l);
  const m = personalise(r, { email: to, locale: l, token: "test" });
  await sendMail({ ...m, subject: `[TEST] ${m.subject}` });
  return { ok: true };
}

const BATCH = 100;

/**
 * Sends an issue to every ACTIVE subscriber, 100 per Resend batch call, in each subscriber's language.
 * Each email is recorded in NewsletterDelivery, so calling this again resumes without sending duplicates.
 */
export async function sendIssue(id: number) {
  const cfg = await getMailConfig();
  if (!cfg) throw new Error("还没有配置邮件发送（后台 → 邮件订阅 → 发送设置）");
  const issue = await prisma.newsletter.findUniqueOrThrow({ where: { id } });
  const recipients = await prisma.subscriber.count({ where: { status: "ACTIVE" } });
  await prisma.newsletter.update({ where: { id }, data: { status: "SENDING", recipients, error: null } });

  const items = await loadItems(issue);
  const rendered = new Map<string, Awaited<ReturnType<typeof renderIssue>>>();
  const renderFor = async (l: string) => {
    const key = isLocale(l) ? l : "en";
    if (!rendered.has(key)) rendered.set(key, await renderIssue(issue, key as Locale, items));
    return rendered.get(key)!;
  };

  let lastError: string | null = null;
  for (let cursor = 0; ; ) {
    // ACTIVE subscribers without a delivery record for this issue yet
    const batch = await prisma.subscriber.findMany({
      where: { status: "ACTIVE", id: { gt: cursor }, deliveries: { none: { newsletterId: id } } },
      orderBy: { id: "asc" },
      take: BATCH,
      select: { id: true, email: true, locale: true, token: true },
    });
    if (!batch.length) break;
    cursor = batch[batch.length - 1].id;
    const mails = await Promise.all(batch.map(async (s) => personalise(await renderFor(s.locale), s)));
    const results = await sendBatch(cfg, mails);
    await prisma.newsletterDelivery.createMany({
      data: batch.map((s, i) => ({ newsletterId: id, subscriberId: s.id, ok: results[i].ok, resendId: results[i].id ?? null, error: results[i].error ?? null })),
      skipDuplicates: true,
    });
    const okIds = batch.filter((_, i) => results[i].ok).map((s) => s.id);
    if (okIds.length) await prisma.subscriber.updateMany({ where: { id: { in: okIds } }, data: { lastSentAt: new Date() } });
    const failed = results.filter((r) => !r.ok);
    if (failed.length) lastError = failed[0].error ?? "send failed";
    await prisma.newsletter.update({
      where: { id },
      data: { sent: { increment: okIds.length }, failed: { increment: failed.length } },
    });
    // a whole batch rejected (bad key, unverified domain): stop instead of failing every subscriber
    if (!okIds.length) break;
    await new Promise((r) => setTimeout(r, 600)); // stay under Resend's default 2 requests/second
  }
  const done = await prisma.newsletter.findUniqueOrThrow({ where: { id } });
  return prisma.newsletter.update({
    where: { id },
    data: { status: done.sent > 0 ? "SENT" : "FAILED", sentAt: done.sent > 0 ? new Date() : null, error: lastError },
  });
}

/** Retry the subscribers whose email failed last time (their delivery rows are cleared, then the send resumes). */
export async function retryFailed(id: number) {
  const removed = await prisma.newsletterDelivery.deleteMany({ where: { newsletterId: id, ok: false } });
  await prisma.newsletter.update({ where: { id }, data: { failed: { decrement: removed.count } } });
  return sendIssue(id);
}

export const NEWSLETTER_LOCALES = LOCALES;
