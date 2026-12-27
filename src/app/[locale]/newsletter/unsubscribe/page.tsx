import Link from "next/link";
import UnsubscribeButton from "@/components/UnsubscribeButton";
import { fmt, getDict } from "@/lib/i18n";
import { followerByToken } from "@/lib/follows";
import { findByToken } from "@/lib/newsletter";
import { SITE_NAME, type Locale } from "@/lib/site";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

type P = { params: Promise<{ locale: Locale }>; searchParams: Promise<{ token?: string }> };

/** Asks before unsubscribing (a GET must not change anything: link scanners in mail systems open every link). */
export default async function UnsubscribePage({ params, searchParams }: P) {
  const { locale } = await params;
  const { token = "" } = await searchParams;
  const d = getDict(locale);
  const sub = (await findByToken(token)) ?? (await followerByToken(token));
  return (
    <div className="wm-container" style={{ paddingTop: 48, paddingBottom: 48, maxWidth: 640 }}>
      <div className="wm-panel od-nl-result">
        <h1 className="wm-h1" style={{ fontSize: 26 }}>{d.nlUnsubTitle}</h1>
        {!sub ? (
          <p className="wm-muted">{d.nlUnsubFail}</p>
        ) : sub.status === "UNSUBSCRIBED" ? (
          <p className="wm-muted">{d.nlUnsubDone}</p>
        ) : (
          <>
            <p className="wm-muted">{fmt(d.nlUnsubAsk, { site: SITE_NAME, email: sub.email })}</p>
            <UnsubscribeButton token={token} label={d.nlUnsubButton} done={d.nlUnsubDone} />
          </>
        )}
        <Link href={`/${locale}`} className="wm-link" style={{ display: "inline-block", marginTop: 16 }}>{d.home} →</Link>
      </div>
    </div>
  );
}
