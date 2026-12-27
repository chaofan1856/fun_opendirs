"use client";

import { useState } from "react";

export default function SignOutButton({ locale, label }: { locale: string; label: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="od-btn od-btn-ghost"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        const r = await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
        if (r?.ok) location.assign(`/${locale}`);
        else setBusy(false);
      }}
    >
      {label}
    </button>
  );
}
