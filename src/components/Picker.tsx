"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { MINUTES, MOODS, type Minutes, type Mood } from "@/lib/fun";
import { fmt, getDict, ts } from "@/lib/i18n";
import type { ToolCardDTO } from "@/lib/queries";
import type { Locale } from "@/lib/site";
import { outboundUrl } from "@/lib/url";
import { Shuffle } from "./Shuffle";
import { SiteChips, ToolLogo } from "./ToolCard";

type Pick = { count: number; site: ToolCardDTO | null };

/** Home page hero: "I have … / I feel like …" → a random site that fits. */
export default function Picker({ locale, total }: { locale: Locale; total: number }) {
  const d = getDict(locale);
  const [time, setTime] = useState<Minutes | null>(null);
  const [mood, setMood] = useState<Mood | null>(null);
  const [res, setRes] = useState<Pick>({ count: total, site: null });
  const [shown, setShown] = useState(false); // the card appears after the first "take me somewhere"
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const seen = useRef<number[]>([]);
  const last = useRef(0);

  const draw = useCallback(async (t: Minutes | null, m: Mood | null) => {
    const turn = ++last.current;
    setBusy(true);
    setFailed(false);
    const q = new URLSearchParams();
    if (t) q.set("t", String(t));
    if (m) q.set("mood", m);
    if (seen.current.length) q.set("skip", seen.current.join(","));
    const r: Pick | null = await fetch(`/api/random?${q}`).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    if (turn !== last.current) return; // a newer choice is on its way
    setBusy(false);
    if (!r) return setFailed(true);
    setRes(r);
    if (r.site) seen.current = [...seen.current, r.site.id].slice(-60);
  }, []);

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    draw(time, mood);
  }, [time, mood, draw]);

  const chip = (on: boolean, label: string, pick: () => void, key: string) => (
    <button key={key} type="button" className={`fun-chip${on ? " on" : ""}`} aria-pressed={on} onClick={pick}>{label}</button>
  );
  const s = shown ? res.site : null;
  return (
    <div className="fun-picker">
      <div className="fun-picker-in">
        <div className="fun-pick-row" role="group" aria-label={d.filterTime}>
          <span className="fun-pick-label">{d.filterTime}</span>
          <div className="fun-pick-opts">
            {MINUTES.map((m) => chip(time === m, d.times[m], () => setTime(m), String(m)))}
            {chip(time === null, d.pickAny, () => setTime(null), "any")}
          </div>
        </div>
        <div className="fun-pick-row" role="group" aria-label={d.filterMood}>
          <span className="fun-pick-label">{d.filterMood}</span>
          <div className="fun-pick-opts">
            {MOODS.map((m) => chip(mood === m, d.moods[m], () => setMood(m), m))}
            {chip(mood === null, d.pickUnsure, () => setMood(null), "any")}
          </div>
        </div>
        <div className="fun-pick-foot">
          <span className="wm-muted" aria-live="polite">{fmt(d.matchCount, { n: res.count })}</span>
          <button
            type="button"
            className="wm-grad-btn od-btn fun-go"
            disabled={busy}
            onClick={() => {
              setShown(true);
              // the filter change already drew one: show it first instead of throwing it away
              if (shown || !res.site) draw(time, mood);
            }}
          >
            <Shuffle /> {shown && res.site ? d.roamNext : d.pickGo}
          </button>
        </div>
        {failed && <p className="fun-pick-none" role="alert">{d.authErrMail}</p>}
        {!failed && res.count === 0 && <p className="fun-pick-none">{d.pickNone}</p>}
        {s && (
          <div className="fun-pick-card" style={{ ["--h" as string]: s.category.hue }} aria-live="polite">
            <ToolLogo key={s.id} name={s.name} src={s.logoUrl} size={56} className="fun-pick-logo" />
            <div className="fun-pick-text">
              <Link href={`/${locale}/sites/${s.slug}`}><b dir="auto">{s.name}</b></Link>
              <span>{ts(s.tagline, locale)}</span>
              <SiteChips site={s} d={d} />
            </div>
            <a className="fun-ghost" href={outboundUrl(s.url)} target="_blank" rel="noopener" onClick={() => navigator.sendBeacon?.(`/api/track/click/${s.id}`)}>{d.visit} ↗</a>
          </div>
        )}
      </div>
    </div>
  );
}
