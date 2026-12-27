"use client";

import { useMine } from "@/lib/me-store";
import { useSaveError } from "./useSaveError";

function Chip({ id, icon, name, locale }: { id: number; icon: string; name: string; locale: string }) {
  const [on, toggle] = useMine("follow", id, locale, useSaveError(locale));
  return (
    <button type="button" className={`wm-chip od-follow-chip${on ? " on" : ""}`} aria-pressed={on} onClick={toggle}>
      <span aria-hidden>{icon}</span> {name} {on && <span aria-hidden>✓</span>}
    </button>
  );
}

export default function FollowPicker({ categories, locale }: { categories: { id: number; icon: string; name: string }[]; locale: string }) {
  return (
    <div className="wm-chips" style={{ justifyContent: "flex-start", marginTop: 0 }}>
      {categories.map((c) => <Chip key={c.id} {...c} locale={locale} />)}
    </div>
  );
}
