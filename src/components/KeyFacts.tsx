import { fmtDate, getDict, ts } from "@/lib/i18n";
import type { Locale } from "@/lib/site";

export type FactsInput = {
  minutes: number;
  moods: string[];
  sound: boolean;
  warning: string | null;
  textLang: string;
  signup: boolean;
  category: { name: unknown };
  lastCheckedAt: Date | null;
  lastVerifiedAt: Date | null;
  updatedAt: Date;
};

/** "Before you open it": the same rows on the site page and in its Markdown twin. */
export function factRows(t: FactsInput, locale: Locale): { label: string; value: string; warn?: boolean }[] {
  const d = getDict(locale);
  return [
    { label: d.category, value: ts(t.category.name, locale) },
    { label: d.filterTime, value: d.times[t.minutes] ?? String(t.minutes) },
    ...(t.moods.length ? [{ label: d.filterMood, value: t.moods.map((m) => d.moods[m]).filter(Boolean).join(" · ") }] : []),
    { label: d.soundLabel, value: t.sound ? d.hasSound : d.noSound },
    { label: d.textLangLabel, value: d.textLangs[t.textLang] ?? t.textLang },
    { label: d.signupLabel, value: t.signup ? d.signupYes : d.signupNo },
    { label: d.costLabel, value: d.costFree },
    ...(t.warning ? [{ label: d.warningLabel, value: d.warnings[t.warning] ?? t.warning, warn: true }] : []),
    { label: d.lastVerified, value: fmtDate(t.lastCheckedAt ?? t.lastVerifiedAt ?? t.updatedAt, locale) },
  ];
}

export default function KeyFacts({ tool, locale }: { tool: FactsInput; locale: Locale }) {
  return (
    <table className="wm-facts">
      <tbody>
        {factRows(tool, locale).map((r) => (
          <tr key={r.label}>
            <th scope="row">{r.label}</th>
            <td>{r.warn ? <span className="fun-tag fun-tag-warn">⚠ {r.value}</span> : r.value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
