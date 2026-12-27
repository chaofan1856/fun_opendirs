"use client";

import { useMine } from "@/lib/me-store";
import { useSaveError } from "./useSaveError";

/** Bookmark toggle: an icon on tool cards, a full button on the tool page. */
export default function SaveButton({ toolId, locale, labels, full = false }: { toolId: number; locale: string; labels: { save: string; saved: string }; full?: boolean }) {
  const [on, toggle] = useMine("save", toolId, locale, useSaveError(locale));
  const label = on ? labels.saved : labels.save;
  return (
    <button type="button" className={`${full ? "od-save-full" : "od-save"}${on ? " on" : ""}`} aria-pressed={on} aria-label={label} title={label} onClick={toggle}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden>
        <path d="M6 3h12a1 1 0 0 1 1 1v17l-7-5-7 5V4a1 1 0 0 1 1-1z" />
      </svg>
      {full && <span>{label}</span>}
    </button>
  );
}
