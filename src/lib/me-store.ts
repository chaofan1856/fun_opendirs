"use client";

// Saved tools and followed categories of the signed-in member, loaded once per page load and shared by every button.
// Pages are static, so this is the only way they learn who is looking. Visitors without the od_in cookie cost nothing.
import { useEffect, useSyncExternalStore } from "react";

type Kind = "save" | "follow";
type State = Record<Kind, ReadonlySet<number>>;

const EMPTY: State = { save: new Set(), follow: new Set() };
const PENDING = "od_pending";
let state = EMPTY;
let loading: Promise<void> | null = null;
const subs = new Set<() => void>();
const publish = (s: State) => {
  state = s;
  subs.forEach((f) => f());
};
const signedIn = () => /(?:^|;\s*)od_in=1/.test(document.cookie);

export function postMe(body: Record<string, unknown>) {
  return fetch("/api/me", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
}

function toLogin(locale: string, kind: Kind, id: number) {
  // remembered in this tab, and carried out when the visitor comes back signed in
  try {
    sessionStorage.setItem(PENDING, JSON.stringify({ kind, id, at: Date.now() }));
  } catch {}
  location.assign(`/${locale}/login?next=${encodeURIComponent(location.pathname + location.search)}`);
}

function load() {
  loading ??= (async () => {
    if (!signedIn()) return;
    const r = await fetch("/api/me", { cache: "no-store" }).catch(() => null);
    if (!r?.ok) return;
    const j = (await r.json()) as Record<Kind, number[]>;
    publish({ save: new Set(j.save), follow: new Set(j.follow) });
    try {
      const p = JSON.parse(sessionStorage.getItem(PENDING) || "null") as { kind: Kind; id: number; at: number } | null;
      sessionStorage.removeItem(PENDING);
      if (p && Date.now() - p.at < 30 * 60_000 && !state[p.kind].has(p.id)) await apply(p.kind, p.id, true);
    } catch {}
  })();
}

async function apply(kind: Kind, id: number, on: boolean) {
  const flip = (v: boolean) => {
    const next = new Set(state[kind]);
    if (v) next.add(id);
    else next.delete(id);
    publish({ ...state, [kind]: next });
  };
  flip(on);
  const r = await postMe({ op: kind, id, on });
  if (!r?.ok) flip(!on);
  return r?.status ?? 0;
}

/**
 * [is it saved/followed, toggle it]. Toggling signed out goes to the sign-in page and finishes afterwards.
 * onFail gets the HTTP status when it could not be saved (409 = the member's limit is reached, 0 = no connection).
 */
export function useMine(kind: Kind, id: number, locale: string, onFail: (status: number) => void): [boolean, () => void] {
  useEffect(load, []);
  const on = useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => state[kind].has(id),
    () => false,
  );
  return [
    on,
    async () => {
      if (!signedIn()) return toLogin(locale, kind, id);
      const status = await apply(kind, id, !on);
      if (status === 401) toLogin(locale, kind, id);
      else if (status !== 200) onFail(status);
    },
  ];
}
