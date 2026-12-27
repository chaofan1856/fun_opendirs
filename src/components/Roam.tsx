"use client";

import { Switch } from "antd";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { getDict, ts } from "@/lib/i18n";
import type { ToolCardDTO } from "@/lib/queries";
import type { Locale } from "@/lib/site";
import { outboundUrl } from "@/lib/url";
import Cover, { CatIcon } from "./Cover";
import SaveButton from "./SaveButton";
import { Shuffle } from "./Shuffle";
import { SiteChips } from "./ToolCard";

/** /roam: one site at a time. "Next" never repeats a site until everything has been shown. */
export default function Roam({ locale }: { locale: Locale }) {
  const d = getDict(locale);
  const [trail, setTrail] = useState<ToolCardDTO[]>([]); // newest first
  const [quiet, setQuiet] = useState(false);
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  const seen = useRef<number[]>([]);
  const turn = useRef(0);

  const next = useCallback(async (q: boolean) => {
    const mine = ++turn.current;
    setBusy(true);
    setFailed(false);
    const r = await fetch(`/api/random?${q ? "quiet=1&" : ""}skip=${seen.current.join(",")}`).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    if (mine !== turn.current) return;
    setBusy(false);
    const s = r?.site as ToolCardDTO | null;
    if (!s) return setFailed(true);
    seen.current = [...seen.current.filter((id) => id !== s.id), s.id].slice(-200);
    setTrail((t) => [s, ...t.filter((x) => x.id !== s.id)].slice(0, 9));
  }, []);
  useEffect(() => {
    next(false);
  }, [next]);

  const s = trail[0];
  return (
    <div className="fun-roam">
      <div className="fun-roam-top">
        <h1 className="wm-h1">{d.roam}</h1>
        <label className="fun-roam-quiet"><Switch size="small" checked={quiet} onChange={(v) => { setQuiet(v); if (v && s?.sound) next(v); }} /> {d.quietOnly}</label>
      </div>
      {failed && <p className="fun-pick-none" role="alert">{d.authErrMail}</p>}
      {!s && !failed && <div className="fun-roam-card fun-roam-load" aria-busy="true" />}
      {s && (
        <article key={s.id} className="fun-roam-card" aria-live="polite">
          <Cover site={s} big />
          <div className="fun-roam-body">
            <Link href={`/${locale}/category/${s.category.slug}`} className="fun-cat-link" style={{ ["--h" as string]: s.category.hue }}><CatIcon cat={s.category} size={17} /> {ts(s.category.name, locale)}</Link>
            <h2 dir="auto">{s.name}</h2>
            <p>{ts(s.tagline, locale)}</p>
            <SiteChips site={s} d={d} moods={2} />
            <div className="fun-roam-actions">
              <a className="wm-grad-btn od-btn" href={outboundUrl(s.url)} target="_blank" rel="noopener" onClick={() => navigator.sendBeacon?.(`/api/track/click/${s.id}`)}>{d.visit} ↗</a>
              <SaveButton toolId={s.id} locale={locale} labels={{ save: d.meSave, saved: d.meSaved }} full />
              <Link className="wm-link" href={`/${locale}/sites/${s.slug}`}>{d.about1} →</Link>
            </div>
          </div>
        </article>
      )}
      <div className="fun-roam-next">
        <button type="button" className="fun-ghost" disabled={busy} onClick={() => next(quiet)}><Shuffle /> {d.roamNext}</button>
      </div>
      {trail.length > 1 && (
        <section className="fun-trail">
          <h2>{d.roamRecent}</h2>
          <div>
            {trail.slice(1).map((x) => (
              <Link key={x.id} href={`/${locale}/sites/${x.slug}`} style={{ ["--h" as string]: x.category.hue }}><CatIcon cat={x.category} size={17} /> <span dir="auto">{x.name}</span></Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
