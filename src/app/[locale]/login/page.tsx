import { redirect } from "next/navigation";
import LoginForm from "@/components/LoginForm";
import { getDict } from "@/lib/i18n";
import { getMember, safeNext } from "@/lib/members";
import type { Locale } from "@/lib/site";

export const dynamic = "force-dynamic";

type P = { params: Promise<{ locale: Locale }>; searchParams: Promise<{ next?: string | string[] }> };

export async function generateMetadata({ params }: P) {
  const { locale } = await params;
  return { title: getDict(locale).authTitle, robots: { index: false, follow: false } };
}

export default async function LoginPage({ params, searchParams }: P) {
  const { locale } = await params;
  const next = safeNext((await searchParams).next, locale);
  if (await getMember()) redirect(next);
  const d = getDict(locale);
  return (
    <div className="wm-container od-login">
      <div className="wm-panel">
        <h1 className="wm-h1" style={{ fontSize: 26 }}>{d.authTitle}</h1>
        <p className="wm-muted" style={{ margin: "0 0 20px", lineHeight: 1.6 }}>{d.authSub}</p>
        <LoginForm
          locale={locale}
          next={next}
          labels={{
            email: d.authEmail, send: d.authSend, sent: d.authSent, code: d.authCode, verify: d.authVerify, resend: d.authResend, change: d.authChange,
            errors: { email: d.nlInvalid, code: d.authErrCode, rate: d.authErrRate, wait: d.authErrRate, mail: d.authErrMail, blocked: d.authErrBlocked, network: d.authErrMail },
          }}
        />
      </div>
    </div>
  );
}
