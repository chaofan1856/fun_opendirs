// Admin operations for the newsletter: subscribers, issues, sending, Resend settings.
import "server-only";
import { randomBytes } from "node:crypto";
import type { Prisma, SubscriberStatus } from "@prisma/client";
import { cleanLocalized } from "./admin-content";
import { prisma } from "./db";
import { type MailSetting, getMailConfig, getMailSetting, sendMail } from "./mail";
import { EMAIL_RE, createWeeklyDraft, previewIssue, retryFailed, sendIssue, sendTest, weeklyPicks } from "./newsletter";
import { LOCALES, SITE_NAME, isLocale } from "./site";

const STATUSES: SubscriberStatus[] = ["PENDING", "ACTIVE", "UNSUBSCRIBED", "BOUNCED"];

// ---------------------------------------------------------------- subscribers

export async function listSubscribers(q: string, status: string, page: number) {
  const take = 50;
  const where: Prisma.SubscriberWhereInput = {
    ...(STATUSES.includes(status as SubscriberStatus) ? { status: status as SubscriberStatus } : {}),
    ...(q.trim() ? { email: { contains: q.trim().toLowerCase() } } : {}),
  };
  const [rows, total, groups, byLocale] = await Promise.all([
    prisma.subscriber.findMany({ where, orderBy: { id: "desc" }, skip: (Math.max(1, page) - 1) * take, take, omit: { token: true } }),
    prisma.subscriber.count({ where }),
    prisma.subscriber.groupBy({ by: ["status"], _count: true }),
    prisma.subscriber.groupBy({ by: ["locale"], where: { status: "ACTIVE" }, _count: true }),
  ]);
  return {
    rows,
    total,
    counts: Object.fromEntries(groups.map((g) => [g.status, g._count])),
    locales: Object.fromEntries(byLocale.map((g) => [g.locale, g._count])),
  };
}

/** Adds pasted addresses (one per line or comma separated) as ACTIVE subscribers. Existing ones are left as they are. */
export async function importSubscribers(text: unknown, locale: unknown) {
  const l = isLocale(locale) ? locale : "en";
  const emails = [...new Set(String(text ?? "").toLowerCase().split(/[\s,;，；]+/).map((s) => s.trim()).filter(Boolean))];
  const valid = emails.filter((e) => EMAIL_RE.test(e) && e.length <= 200);
  const res = await prisma.subscriber.createMany({
    data: valid.map((email) => ({ email, locale: l, status: "ACTIVE" as const, source: "import", confirmedAt: new Date(), token: randomBytes(24).toString("base64url") })),
    skipDuplicates: true,
  });
  return { added: res.count, skipped: valid.length - res.count, invalid: emails.length - valid.length };
}

export async function setSubscriberStatus(id: number, status: unknown) {
  if (!STATUSES.includes(status as SubscriberStatus)) throw new Error("bad status");
  const s = status as SubscriberStatus;
  await prisma.subscriber.update({
    where: { id },
    data: { status: s, ...(s === "UNSUBSCRIBED" ? { unsubscribedAt: new Date() } : {}), ...(s === "ACTIVE" ? { confirmedAt: new Date(), unsubscribedAt: null } : {}) },
  });
  return { ok: true };
}

export async function deleteSubscriber(id: number) {
  await prisma.subscriber.delete({ where: { id } });
  return { ok: true };
}

/** CSV of subscribers (optionally one status) for backup or moving to another tool. */
export async function exportSubscribersCsv(status: string) {
  const rows = await prisma.subscriber.findMany({
    where: STATUSES.includes(status as SubscriberStatus) ? { status: status as SubscriberStatus } : {},
    orderBy: { id: "asc" },
    select: { email: true, locale: true, status: true, source: true, createdAt: true, confirmedAt: true, unsubscribedAt: true, lastSentAt: true },
  });
  const cell = (v: unknown) => {
    const s = v instanceof Date ? v.toISOString() : v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = ["email", "locale", "status", "source", "createdAt", "confirmedAt", "unsubscribedAt", "lastSentAt"];
  return [head.join(","), ...rows.map((r) => head.map((h) => cell(r[h as keyof typeof r])).join(","))].join("\n");
}

// ---------------------------------------------------------------- issues

export async function listNewsletters() {
  return prisma.newsletter.findMany({ orderBy: { id: "desc" }, take: 100 });
}

export async function getNewsletter(id: number) {
  return prisma.newsletter.findUniqueOrThrow({ where: { id } });
}

export async function saveNewsletter(b: Record<string, unknown>) {
  const ids = (v: unknown) => (Array.isArray(v) ? v.map(Number).filter((n) => Number.isInteger(n) && n > 0) : []).slice(0, 30);
  const data = {
    subject: cleanLocalized(b.subject) as Prisma.InputJsonValue,
    intro: cleanLocalized(b.intro) as Prisma.InputJsonValue,
    toolIds: ids(b.toolIds),
    postIds: ids(b.postIds),
  };
  if (!data.toolIds.length && !data.postIds.length) throw new Error("至少选择一个网站或一篇文章");
  if (b.id) {
    const cur = await prisma.newsletter.findUniqueOrThrow({ where: { id: Number(b.id) } });
    if (cur.status === "SENDING" || cur.status === "SENT") throw new Error("已发送或发送中的内容不能修改，可以「复制为新草稿」");
    return prisma.newsletter.update({ where: { id: cur.id }, data });
  }
  return prisma.newsletter.create({ data: { ...data, kind: "MANUAL" } });
}

export async function deleteNewsletter(id: number) {
  const cur = await prisma.newsletter.findUniqueOrThrow({ where: { id } });
  if (cur.status === "SENDING") throw new Error("正在发送，不能删除");
  await prisma.newsletter.delete({ where: { id } });
  return { ok: true };
}

export async function duplicateNewsletter(id: number) {
  const cur = await prisma.newsletter.findUniqueOrThrow({ where: { id } });
  return prisma.newsletter.create({ data: { kind: cur.kind, subject: cur.subject ?? {}, intro: cur.intro ?? {}, toolIds: cur.toolIds, postIds: cur.postIds } });
}

export { createWeeklyDraft, previewIssue, sendTest, weeklyPicks };

/** Checks that sending can start; the caller runs `startSend` after the response. */
export async function prepareSend(id: number) {
  const cfg = await getMailConfig();
  if (!cfg) throw new Error("还没有配置邮件发送（邮件订阅 → 发送设置）");
  const cur = await prisma.newsletter.findUniqueOrThrow({ where: { id } });
  if (cur.status === "SENDING" && Date.now() - cur.updatedAt.getTime() < 10 * 60_000) throw new Error("正在发送中");
  if (cur.status === "SENT") throw new Error("已经发送过了；要再发一次请「复制为新草稿」");
  const active = await prisma.subscriber.count({ where: { status: "ACTIVE" } });
  if (!active) throw new Error("还没有有效的订阅用户");
  // sending again after a failure (e.g. the key was fixed): the failed addresses get another try
  const cleared = await prisma.newsletterDelivery.deleteMany({ where: { newsletterId: id, ok: false } });
  await prisma.newsletter.update({ where: { id }, data: { status: "SENDING", recipients: active, failed: { decrement: cleared.count } } });
  return { recipients: active };
}

export async function startSend(id: number, retry = false) {
  try {
    await (retry ? retryFailed(id) : sendIssue(id));
  } catch (e) {
    await prisma.newsletter.update({ where: { id }, data: { status: "FAILED", error: (e as Error).message.slice(0, 500) } });
  }
}

// ---------------------------------------------------------------- settings

/** "re_abc…wxyz": enough to recognise the key, never the key itself. */
const mask = (k?: string) => (k ? `${k.slice(0, 6)}…${k.slice(-4)}` : "");

export async function getMailSettingsAdmin() {
  const s = await getMailSetting();
  const cfg = await getMailConfig();
  return {
    from: s.from ?? "",
    replyTo: s.replyTo ?? "",
    doubleOptIn: s.doubleOptIn !== false,
    weeklyAuto: Boolean(s.weeklyAuto),
    hasKey: Boolean(s.apiKey),
    keyHint: mask(s.apiKey),
    envKey: !s.apiKey && Boolean(process.env.RESEND_API_KEY),
    ready: Boolean(cfg),
    defaultFrom: `${SITE_NAME} <news@your-domain.com>`,
  };
}

export async function saveMailSettings(b: Record<string, unknown>) {
  const prev = await getMailSetting();
  const typed = String(b.apiKey ?? "").trim();
  if (typed && !/^re_[A-Za-z0-9_]{10,}$/.test(typed)) throw new Error("Resend 的 API Key 以 re_ 开头，请检查是否填错");
  const from = String(b.from ?? "").trim();
  if (from && !/^(.+<\s*[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+\s*>|[^\s@]+@[^\s@]+\.[^\s@]+)$/.test(from)) throw new Error("发件人格式应为 opendirs fun <news@你的域名> 或 news@你的域名");
  const replyTo = String(b.replyTo ?? "").trim();
  if (replyTo && !EMAIL_RE.test(replyTo)) throw new Error("回复邮箱格式不正确");
  const apiKey = b.clearKey ? undefined : typed || prev.apiKey;
  const v: MailSetting = { ...(apiKey ? { apiKey } : {}), ...(from ? { from } : {}), ...(replyTo ? { replyTo } : {}), doubleOptIn: b.doubleOptIn !== false, weeklyAuto: Boolean(b.weeklyAuto) };
  await prisma.setting.upsert({ where: { key: "mail" }, update: { value: v }, create: { key: "mail", value: v } });
  return { ok: true };
}

/** Sends a plain test email with the saved settings. */
export async function testMail(to: unknown) {
  const addr = String(to ?? "").trim();
  if (!EMAIL_RE.test(addr)) throw new Error("请填写有效的收件邮箱");
  const cfg = await getMailConfig();
  if (!cfg) throw new Error("请先填写并保存 API Key 和发件人");
  const r = await sendMail({ to: addr, subject: `${SITE_NAME} 邮件发送测试`, html: `<p>这是一封测试邮件，说明 Resend 配置正确。</p><p>Languages: ${LOCALES.length}</p>`, text: "这是一封测试邮件，说明 Resend 配置正确。" }, cfg);
  return { ok: true, id: r.id };
}
