"use client";

import { useMine } from "@/lib/me-store";
import { useSaveError } from "./useSaveError";

/** Follow a category: its new tools arrive in one weekly email. */
export default function FollowButton({ categoryId, locale, labels }: { categoryId: number; locale: string; labels: { follow: string; following: string; hint: string } }) {
  const [on, toggle] = useMine("follow", categoryId, locale, useSaveError(locale));
  return (
    <span className="od-follow-cat">
      <button type="button" className={`od-save-full${on ? " on" : ""}`} aria-pressed={on} onClick={toggle}>
        <span aria-hidden>{on ? "✓" : "🔔"}</span> <span>{on ? labels.following : labels.follow}</span>
      </button>
      <small>{labels.hint}</small>
    </span>
  );
}
