import Link from "next/link";
import { fmt, getDict, ts } from "@/lib/i18n";
import type { Locale } from "@/lib/site";

export default function HubCard({ hub, locale }: { hub: { slug: string; icon: string; hue: number; name: unknown; tagline: unknown; count: number }; locale: Locale }) {
  const d = getDict(locale);
  return (
    <Link href={`/${locale}/lists/${hub.slug}`} className="od-hub-card" style={{ ["--h" as string]: hub.hue }}>
      <span className="od-hub-icon" aria-hidden>{hub.icon}</span>
      <span className="od-hub-name">{ts(hub.name, locale)}</span>
      <span className="od-hub-tagline">{ts(hub.tagline, locale)}</span>
      <span className="od-hub-foot">
        <span>{fmt(d.hubToolCount, { n: hub.count })}</span>
        <span className="od-hub-go">{d.exploreHub} →</span>
      </span>
    </Link>
  );
}
