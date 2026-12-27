import Link from "next/link";
import { getDict } from "@/lib/i18n";
import { confirmSubscription } from "@/lib/newsletter";
import type { Locale } from "@/lib/site";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

type P = { params: Promise<{ locale: Locale }>; searchParams: Promise<{ token?: string }> };

export default async function ConfirmPage({ params, searchParams }: P) {
  const { locale } = await params;
  const { token = "" } = await searchParams;
  const d = getDict(locale);
  const ok = token ? await confirmSubscription(token) : null;
  return (
    <div className="wm-container" style={{ paddingTop: 48, paddingBottom: 48, maxWidth: 640 }}>
      <div className="wm-panel od-nl-result">
        <div className="od-nl-result-icon" aria-hidden>{ok ? "✅" : "⚠️"}</div>
        <h1 className="wm-h1" style={{ fontSize: 26 }}>{ok ? d.nlConfirmedTitle : d.nlConfirmFail}</h1>
        {ok && <p className="wm-muted">{d.nlDoneActive}</p>}
        <Link href={`/${locale}`} className="wm-grad-btn od-btn" style={{ marginTop: 12 }}>{d.home} →</Link>
      </div>
    </div>
  );
}
