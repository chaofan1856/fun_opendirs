// Visitor accounts: sign-up and sign-in are the same step, a 6-digit code emailed through Resend (no password).
// Members see every page of the listings; other visitors see the first page only (see isGated / canSeeAll).
import "server-only";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { cookies } from "next/headers";
import { cache } from "react";
import { prisma } from "./db";
import { fmt, getDict } from "./i18n";
import { getMailConfig, sendMail } from "./mail";
import { EMAIL_RE, esc, mailLayout } from "./newsletter";
import { getSetting } from "./settings";
import { SITE_NAME, SITE_URL, isLocale, type Locale } from "./site";

export const SESSION_COOKIE = "od_session";
/** Readable by the page script, so static pages can show "Account" without a request. Carries no secret. */
export const HINT_COOKIE = "od_in";
const SESSION_DAYS = 90;
const CODE_MINUTES = 10;
const RESEND_SECONDS = 60;
const MAX_ATTEMPTS = 5;

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export class MemberError extends Error {
  constructor(public code: "email" | "wait" | "mail" | "code" | "blocked") {
    super(code);
  }
}

/** The address as stored, or null when it is not a usable email. */
export function normalizeEmail(raw: string): string | null {
  const email = raw.trim().toLowerCase();
  return EMAIL_RE.test(email) && email.length <= 200 && !/[<>",;]/.test(email) ? email : null;
}

// ---------------------------------------------------------------- codes

export async function sendCode(email: string, rawLocale: string) {
  const cfg = await getMailConfig();
  if (!cfg) throw new MemberError("mail");
  const now = Date.now();
  const last = await prisma.emailCode.findUnique({ where: { email } });
  if (last && now - last.sentAt.getTime() < RESEND_SECONDS * 1000) throw new MemberError("wait");

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const data = { codeHash: sha(`${email}:${code}`), attempts: 0, sentAt: new Date(now), expiresAt: new Date(now + CODE_MINUTES * 60_000) };
  await prisma.emailCode.upsert({ where: { email }, update: data, create: { email, ...data } });
  // housekeeping: old codes and sessions
  await prisma.emailCode.deleteMany({ where: { expiresAt: { lt: new Date(now - 864e5) } } });
  await prisma.userSession.deleteMany({ where: { expiresAt: { lt: new Date(now) } } });

  const l: Locale = isLocale(rawLocale) ? rawLocale : "en";
  const d = getDict(l);
  const intro = fmt(d.mailCodeBody, { site: SITE_NAME });
  const body = `
    <p style="margin:0 0 18px;font-size:16px;line-height:1.6;color:#334155">${esc(intro)}</p>
    <p dir="ltr" style="margin:0 0 20px;font-size:34px;font-weight:800;letter-spacing:.28em;color:#4f46e5">${code}</p>
    <p style="margin:0;font-size:13px;color:#64748b">${esc(d.mailCodeIgnore)}</p>`;
  try {
    await sendMail(
      { to: email, subject: fmt(d.mailCodeSubject, { code, site: SITE_NAME }), html: mailLayout(l, body, null), text: `${intro}\n\n${code}\n\n${d.mailCodeIgnore}` },
      cfg,
    );
  } catch (e) {
    console.error("[members] code email failed:", (e as Error).message);
    await prisma.emailCode.deleteMany({ where: { email } }); // let the visitor try again right away
    throw new MemberError("mail");
  }
}

/** Checks the code, creates the account on first use and opens a session. Returns the session token. */
export async function verifyCode(email: string, code: string, rawLocale: string) {
  // count the attempt first, atomically, so parallel guesses cannot get past the limit
  const live = { email, expiresAt: { gt: new Date() } };
  const tried = await prisma.emailCode.updateMany({ where: { ...live, attempts: { lt: MAX_ATTEMPTS } }, data: { attempts: { increment: 1 } } });
  if (!tried.count) throw new MemberError("code");
  const used = await prisma.emailCode.deleteMany({ where: { ...live, codeHash: sha(`${email}:${code}`) } });
  if (!used.count) throw new MemberError("code");

  const user = await prisma.user.upsert({
    where: { email },
    update: { lastLoginAt: new Date() },
    create: { email, locale: isLocale(rawLocale) ? rawLocale : "en" },
  });
  if (user.blocked) throw new MemberError("blocked");
  const token = randomBytes(32).toString("base64url");
  await prisma.userSession.create({ data: { tokenHash: sha(token), userId: user.id, expiresAt: new Date(Date.now() + SESSION_DAYS * 864e5) } });
  return token;
}

// ---------------------------------------------------------------- sessions

const secure = SITE_URL.startsWith("https://");

export async function setSessionCookies(token: string) {
  const c = await cookies();
  const base = { path: "/", sameSite: "lax" as const, secure, maxAge: SESSION_DAYS * 86400 };
  c.set(SESSION_COOKIE, token, { ...base, httpOnly: true });
  c.set(HINT_COOKIE, "1", base);
}

export async function signOut() {
  const c = await cookies();
  const token = c.get(SESSION_COOKIE)?.value;
  if (token) await prisma.userSession.deleteMany({ where: { tokenHash: sha(token) } });
  c.delete(SESSION_COOKIE);
  c.delete(HINT_COOKIE);
}

/** The signed-in member of this request, or null. */
export const getMember = cache(async () => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const s = await prisma.userSession.findUnique({ where: { tokenHash: sha(token) }, include: { user: true } });
  return s && s.expiresAt > new Date() && !s.user.blocked ? s.user : null;
});

// ---------------------------------------------------------------- first page only for visitors

/**
 * Whether visitors are limited to the first page. On by default (Admin → 注册用户), but only while email sending is
 * configured: without it nobody could register, and the limit would lock everyone out.
 */
export const gateOn = cache(async () => (await getSetting("members")).gate !== false && Boolean(await getMailConfig()));

/** True when this listing page needs an account (same answer for everyone, crawlers included). */
export async function isGated(page: number | undefined) {
  return (page ?? 1) > 1 && (await gateOn());
}

/** True when the current visitor may read past the first page. */
export async function canSeeAll() {
  return !(await gateOn()) || Boolean(await getMember());
}

/** Only same-site paths are accepted as the place to return to after signing in. */
export function safeNext(next: unknown, locale: Locale) {
  return typeof next === "string" && /^\/(?![/\\])[^\s\\]*$/.test(next) && next.length <= 500 ? next : `/${locale}/account`;
}

// ---------------------------------------------------------------- admin

export async function listMembers(q: string, page: number) {
  const take = 50;
  const where = q.trim() ? { email: { contains: q.trim().toLowerCase() } } : {};
  const day = new Date(Date.now() - 864e5);
  const week = new Date(Date.now() - 7 * 864e5);
  const [rows, total, all, today, last7, setting, mail] = await Promise.all([
    prisma.user.findMany({ where, orderBy: { id: "desc" }, skip: (Math.max(1, page) - 1) * take, take, omit: { mailToken: true }, include: { _count: { select: { favorites: true, follows: true } } } }),
    prisma.user.count({ where }),
    prisma.user.count(),
    prisma.user.count({ where: { createdAt: { gte: day } } }),
    prisma.user.count({ where: { createdAt: { gte: week } } }),
    getSetting("members"),
    getMailConfig(),
  ]);
  return { rows, total, counts: { all, today, last7 }, gate: setting.gate !== false, mailReady: Boolean(mail) };
}

export async function setMemberBlocked(id: number, blocked: boolean) {
  await prisma.user.update({ where: { id }, data: { blocked } });
  if (blocked) await prisma.userSession.deleteMany({ where: { userId: id } });
  return { ok: true };
}

export async function deleteMember(id: number) {
  await prisma.user.delete({ where: { id } });
  return { ok: true };
}

export async function saveMemberGate(gate: boolean) {
  await prisma.setting.upsert({ where: { key: "members" }, update: { value: { gate } }, create: { key: "members", value: { gate } } });
  return { ok: true };
}
