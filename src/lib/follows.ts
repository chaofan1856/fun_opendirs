// Followed categories: once a week each member gets one email with the new tools of the categories they follow.
import "server-only";
import { randomBytes } from "node:crypto";
import { prisma } from "./db";
import { fmt, getDict, listJoin, ts } from "./i18n";
import { getMailConfig, sendBatch, type OutMail } from "./mail";
import { esc, mailLayout, mailToolRow, oneClickUrl, unsubUrl } from "./newsletter";
import { SITE_NAME, SITE_URL, isLocale, type Locale } from "./site";

const WEEK = 7 * 864e5;
const MAX_TOOLS = 10;
const BATCH = 100;

export async function setFollow(userId: number, categoryId: number, on: boolean) {
  if (!on) {
    await prisma.categoryFollow.deleteMany({ where: { userId, categoryId } });
    return;
  }
  if (!(await prisma.category.count({ where: { id: categoryId } }))) return;
  const before = await prisma.categoryFollow.count({ where: { userId } });
  await prisma.categoryFollow.createMany({ data: { userId, categoryId }, skipDuplicates: true });
  // first follow (or first after stopping): the email covers tools from now on
  if (!before) await prisma.user.update({ where: { id: userId }, data: { digestAt: new Date() } });
  await prisma.user.updateMany({ where: { id: userId, mailToken: null }, data: { mailToken: randomBytes(24).toString("base64url") } });
}

/** The member behind an unsubscribe link, in the shape the unsubscribe page expects. */
export async function followerByToken(token: string) {
  if (!token) return null;
  const u = await prisma.user.findUnique({ where: { mailToken: token }, select: { email: true, _count: { select: { follows: true } } } });
  return u && { email: u.email, status: u._count.follows ? "ACTIVE" : "UNSUBSCRIBED" };
}

export async function stopFollowing(token: string) {
  const u = await prisma.user.findUnique({ where: { mailToken: token }, select: { id: true } });
  if (u) await prisma.categoryFollow.deleteMany({ where: { userId: u.id } });
  return Boolean(u);
}

/**
 * Sends the email to members whose last one is a week old. Called hourly; each member is claimed by moving digestAt
 * forward before sending, so overlapping runs never send twice, and a failed send is put back for the next run.
 */
export async function sendFollowDigests(now = new Date()) {
  const cfg = await getMailConfig();
  if (!cfg) return { due: 0, sent: 0, failed: 0 };
  const due = await prisma.user.findMany({
    where: { blocked: false, digestAt: { lt: new Date(now.getTime() - WEEK) }, mailToken: { not: null }, follows: { some: {} } },
    orderBy: { digestAt: "asc" },
    take: BATCH,
    select: { id: true, email: true, locale: true, digestAt: true, mailToken: true, follows: { select: { categoryId: true } } },
  });
  const mails: OutMail[] = [];
  const claimed: { id: number; digestAt: Date }[] = [];
  for (const u of due) {
    const since = u.digestAt!;
    const claim = await prisma.user.updateMany({ where: { id: u.id, digestAt: since }, data: { digestAt: now } });
    if (!claim.count) continue;
    const where = { status: "PUBLISHED" as const, categoryId: { in: u.follows.map((f) => f.categoryId) }, publishedAt: { gt: since, lte: now } };
    const [total, tools] = await Promise.all([
      prisma.tool.count({ where }),
      prisma.tool.findMany({
        where,
        orderBy: [{ qualityScore: "desc" }, { id: "desc" }],
        take: MAX_TOOLS,
        select: { slug: true, name: true, logoUrl: true, tagline: true, category: { select: { slug: true, name: true } } },
      }),
    ]);
    if (!total) continue; // nothing new this week: no email
    const l: Locale = isLocale(u.locale) ? u.locale : "en";
    const d = getDict(l);
    const names = [...new Set(tools.map((t) => ts(t.category.name, l)))];
    const subject = fmt(d.mailFollowSubject, { n: total, cats: listJoin(names.slice(0, 3), l), site: SITE_NAME });
    const rows = tools.map((t) => mailToolRow(t, l, "follows")).join("");
    const inner = `<h1 style="margin:0 0 10px;font-size:22px;line-height:1.35">${esc(subject)}</h1>
<p style="margin:0 0 8px;font-size:15px;line-height:1.7;color:#334155">${esc(d.mailFollowIntro)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>`;
    const unsub = unsubUrl(l, u.mailToken!);
    mails.push({
      to: u.email,
      subject,
      html: mailLayout(l, inner, unsub),
      text: [d.mailFollowIntro, "", ...tools.map((t) => `- ${t.name}: ${ts(t.tagline, l)}\n  ${SITE_URL}/${l}/sites/${t.slug}`), "", `${d.mailUnsubscribe}: ${unsub}`].join("\n"),
      headers: { "List-Unsubscribe": `<${oneClickUrl(u.mailToken!)}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    });
    claimed.push({ id: u.id, digestAt: since });
  }
  if (!mails.length) return { due: due.length, sent: 0, failed: 0 };
  const results = await sendBatch(cfg, mails);
  let failed = 0;
  for (const [i, r] of results.entries()) {
    if (r.ok) continue;
    if (!failed++) console.error("[follows] send failed:", r.error);
    await prisma.user.updateMany({ where: { id: claimed[i].id, digestAt: now }, data: { digestAt: claimed[i].digestAt } });
  }
  return { due: due.length, sent: mails.length - failed, failed };
}
