import Link from "next/link";
import { getDict } from "@/lib/i18n";
import type { Locale } from "@/lib/site";

/** The two ways to submit: list a tool (free) or book an ad. Shown at the top of both submit pages. */
export default function SubmitSwitch({ locale, active }: { locale: Locale; active: "tool" | "ad" }) {
  const d = getDict(locale);
  const items = [
    { key: "tool", href: `/${locale}/submit`, icon: "＋", title: d.submit, sub: d.submitToolCardSub },
    { key: "ad", href: `/${locale}/submit/ad`, icon: "📣", title: d.submitAd, sub: d.submitAdCardSub },
  ] as const;
  return (
    <nav className="od-submit-switch" aria-label={d.submitMenu}>
      {items.map((it) => (
        <Link key={it.key} href={it.href} className={`od-submit-opt${active === it.key ? " active" : ""}`} aria-current={active === it.key ? "page" : undefined}>
          <span className="od-submit-icon" aria-hidden>{it.icon}</span>
          <span style={{ minWidth: 0 }}>
            <b>{it.title}</b>
            <small>{it.sub}</small>
          </span>
        </Link>
      ))}
    </nav>
  );
}
