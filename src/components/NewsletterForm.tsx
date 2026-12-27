"use client";

// Email sign-up for the weekly digest. Used in the footer (every page), on the homepage and the blog.
import { useState } from "react";

export type NewsletterLabels = { title: string; sub: string; placeholder: string; button: string; donePending: string; doneActive: string; invalid: string };

export default function NewsletterForm({ locale, source, labels, compact = false }: { locale: string; source: string; labels: NewsletterLabels; compact?: boolean }) {
  const [email, setEmail] = useState("");
  const [hp, setHp] = useState("");
  const [state, setState] = useState<{ kind: "idle" | "busy" | "ok" | "error"; msg?: string }>({ kind: "idle" });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) return setState({ kind: "error", msg: labels.invalid });
    setState({ kind: "busy" });
    const r = await fetch("/api/newsletter/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email.trim(), locale, source, website: hp }),
    }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { status?: string } | null;
    if (!r?.ok) return setState({ kind: "error", msg: r?.status === 400 ? labels.invalid : "Error, please try again." });
    setState({ kind: "ok", msg: j?.status === "ACTIVE" ? labels.doneActive : labels.donePending });
  };
  return (
    <div className={`od-nl${compact ? " od-nl-compact" : ""}`}>
      <div className="od-nl-copy">
        <h2 className="od-nl-title">✉️ {labels.title}</h2>
        <p className="od-nl-sub">{labels.sub}</p>
      </div>
      {state.kind === "ok" ? (
        <p className="od-nl-ok" role="status">✓ {state.msg}</p>
      ) : (
        <form className="od-nl-form" onSubmit={submit} noValidate>
          <input
            type="email"
            name="email"
            inputMode="email"
            autoComplete="email"
            required
            placeholder={labels.placeholder}
            aria-label={labels.placeholder}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          {/* honeypot */}
          <input type="text" name="website" tabIndex={-1} autoComplete="off" value={hp} onChange={(e) => setHp(e.target.value)} className="od-hp" aria-hidden />
          <button type="submit" className="wm-grad-btn" disabled={state.kind === "busy"}>{state.kind === "busy" ? "…" : labels.button}</button>
          {state.kind === "error" && <p className="od-nl-err" role="alert">{state.msg}</p>}
        </form>
      )}
    </div>
  );
}
