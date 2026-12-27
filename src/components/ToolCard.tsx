"use client";

import Link from "next/link";
import { useState } from "react";
import { getDict, ts, type Dict } from "@/lib/i18n";
import { logoSrc } from "@/lib/logo";
import type { ToolCardDTO } from "@/lib/queries";
import type { Locale } from "@/lib/site";
import Cover from "./Cover";
import SaveButton from "./SaveButton";

export function ToolLogo({ name, src, size = 46, className = "wm-logo-img", priority = false }: { name: string; src?: string | null; size?: number; className?: string; priority?: boolean }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed)
    return (
      <span className="wm-logo-fallback" style={{ width: size, height: size }} aria-hidden>
        {[...name][0]?.toUpperCase()}
      </span>
    );
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={className}
      src={logoSrc(src, size)}
      alt=""
      width={size}
      height={size}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}

/** Time, sound, warning and first mood: what a visitor wants to know before opening. */
export function SiteChips({ site, d, moods = 1 }: { site: Pick<ToolCardDTO, "minutes" | "moods" | "sound" | "warning">; d: Dict; moods?: number }) {
  return (
    <span className="fun-chips">
      <span className="fun-tag fun-tag-time">{d.times[site.minutes] ?? site.minutes}</span>
      {site.warning && <span className="fun-tag fun-tag-warn">⚠ {d.warnings[site.warning]}</span>}
      {site.sound && <span className="fun-tag">♪ {d.hasSound}</span>}
      {site.moods.slice(0, moods).map((m) => <span key={m} className="fun-tag">{d.moods[m]}</span>)}
    </span>
  );
}

export default function ToolCard({ tool, locale }: { tool: ToolCardDTO; locale: Locale }) {
  const d = getDict(locale);
  return (
    <div className="od-card-wrap">
      <Link href={`/${locale}/sites/${tool.slug}`} className="wm-card fun-card">
        <Cover site={tool} />
        <span className="fun-card-body">
          <span className="fun-card-title">
            <ToolLogo name={tool.name} src={tool.logoUrl} size={22} className="fun-favicon" />
            <b dir="auto">{tool.name}</b>
            {tool.verified && <span className="od-verified od-verified-sm" title={`${d.verified} · ${d.verifiedTip}`}>✓</span>}
          </span>
          <span className="fun-card-desc">{ts(tool.tagline, locale)}</span>
          <SiteChips site={tool} d={d} />
        </span>
      </Link>
      <SaveButton toolId={tool.id} locale={locale} labels={{ save: d.meSave, saved: d.meSaved }} />
    </div>
  );
}
