import { fmt, fmtNum, getDict } from "@/lib/i18n";
import type { Locale } from "@/lib/site";

/** Shown instead of the tools on page 2+ of a listing to visitors without an account. */
export default function MemberGate({ locale, total, back, next }: { locale: Locale; total: number; back: string; next: string }) {
  const d = getDict(locale);
  return (
    <div className="wm-panel od-gate">
      <div className="od-nl-result-icon" aria-hidden>🔓</div>
      <h2>{d.gateTitle}</h2>
      <p>{fmt(d.gateSub, { n: fmtNum(total, locale) })}</p>
      <div className="od-gate-actions">
        <a href={`/${locale}/login?next=${encodeURIComponent(next)}`} rel="nofollow" className="wm-grad-btn od-btn">{d.gateButton} →</a>
        <a href={back} className="od-btn od-btn-ghost">{d.gateBack}</a>
      </div>
    </div>
  );
}
