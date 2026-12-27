// Email through Resend (https://resend.com). Settings live in Admin → 邮件订阅 → 发送设置 (Setting "mail");
// RESEND_API_KEY / MAIL_FROM in the environment are fallbacks. The key never leaves the server.
import "server-only";
import { prisma } from "./db";
import { SITE_NAME } from "./site";

export type MailSetting = {
  apiKey?: string;
  from?: string; // "opendirs <news@your-domain.com>" — the domain must be verified in Resend
  replyTo?: string;
  doubleOptIn?: boolean; // default true: new subscribers confirm by email first
  weeklyAuto?: boolean; // the weekly cron sends the digest automatically
};
export type MailConfig = { apiKey: string; from: string; replyTo?: string; doubleOptIn: boolean; weeklyAuto: boolean };

// RESEND_API_BASE only exists so tests can point at a local mock server
const API = (process.env.RESEND_API_BASE || "https://api.resend.com").replace(/\/$/, "");

export async function getMailSetting(): Promise<MailSetting> {
  const row = await prisma.setting.findUnique({ where: { key: "mail" } }).catch(() => null);
  return (row?.value ?? {}) as MailSetting;
}

/** null when no key or no sender is configured (subscriptions still work, nothing is sent). */
export async function getMailConfig(): Promise<MailConfig | null> {
  const s = await getMailSetting();
  const apiKey = s.apiKey || process.env.RESEND_API_KEY || "";
  const from = s.from || process.env.MAIL_FROM || "";
  if (!apiKey || !from) return null;
  return { apiKey, from, replyTo: s.replyTo || undefined, doubleOptIn: s.doubleOptIn !== false, weeklyAuto: Boolean(s.weeklyAuto) };
}

export type OutMail = { to: string; subject: string; html: string; text: string; headers?: Record<string, string> };

async function resend(cfg: MailConfig, path: string, body: unknown) {
  const res = await fetch(`${API}${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const j = (await res.json().catch(() => ({}))) as { data?: { id: string }[]; id?: string; message?: string; name?: string };
  if (!res.ok) {
    const msg = j.message || res.statusText;
    const err = new Error(
      res.status === 401 || res.status === 403
        ? `Resend 拒绝了请求：${msg}（检查 API Key，以及发件域名是否已在 Resend 验证）`
        : res.status === 422
          ? `Resend 参数错误：${msg}（常见原因：发件人地址的域名没有在 Resend 验证）`
          : `Resend 错误（${res.status}）：${msg}`,
    ) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return j;
}

const payload = (cfg: MailConfig, m: OutMail) => ({
  from: cfg.from,
  to: [m.to],
  subject: m.subject,
  html: m.html,
  text: m.text,
  ...(cfg.replyTo ? { reply_to: cfg.replyTo } : {}),
  ...(m.headers ? { headers: m.headers } : {}),
});

export async function sendMail(m: OutMail, cfg?: MailConfig | null) {
  const c = cfg ?? (await getMailConfig());
  if (!c) throw new Error("还没有配置邮件发送（后台 → 邮件订阅 → 发送设置）");
  const j = await resend(c, "/emails", payload(c, m));
  return { id: j.id ?? "" };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Sends up to 100 emails in one Resend batch call. Retries once after a pause on rate limiting (429).
 * Returns one result per email, in order.
 */
export async function sendBatch(cfg: MailConfig, mails: OutMail[]): Promise<{ ok: boolean; id?: string; error?: string }[]> {
  for (let attempt = 0; ; attempt++) {
    try {
      const j = await resend(cfg, "/emails/batch", mails.map((m) => payload(cfg, m)));
      const ids = j.data ?? [];
      return mails.map((_, i) => ({ ok: true, id: ids[i]?.id }));
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (status === 429 && attempt < 2) {
        await sleep(1500 * (attempt + 1));
        continue;
      }
      return mails.map(() => ({ ok: false, error: (e as Error).message.slice(0, 300) }));
    }
  }
}

export const MAIL_SITE = SITE_NAME;
