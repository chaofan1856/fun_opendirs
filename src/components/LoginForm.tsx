"use client";

import { useEffect, useRef, useState } from "react";

export type LoginLabels = {
  email: string; send: string; sent: string; code: string; verify: string; resend: string; change: string;
  errors: Record<"email" | "code" | "rate" | "wait" | "mail" | "blocked" | "network", string>;
};

/** Email, then the 6-digit code from the inbox. Registers new addresses and signs in existing ones. */
export default function LoginForm({ locale, next, labels }: { locale: string; next: string; labels: LoginLabels }) {
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [hp, setHp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [wait, setWait] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);
  useEffect(() => {
    if (step === "code") codeRef.current?.focus();
  }, [step]);

  const call = async (path: string, body: object) => {
    setBusy(true);
    setError("");
    const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    if (r?.ok) return true;
    const j = (await r?.json().catch(() => null)) as { error?: string } | null;
    setError(labels.errors[(j?.error ?? "") as keyof LoginLabels["errors"]] ?? labels.errors.network);
    setBusy(false);
    return false;
  };
  const send = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) return setError(labels.errors.email);
    if (!(await call("/api/auth/code", { email: email.trim(), locale, website: hp }))) return;
    setBusy(false);
    setCode("");
    setWait(60);
    setStep("code");
  };
  const verify = async (value: string) => {
    if (value.length !== 6) return setError(labels.errors.code);
    // a full page load, so every cached page is fetched again as a member
    if (await call("/api/auth/verify", { email: email.trim(), code: value, locale })) location.assign(next);
  };

  if (step === "email")
    return (
      <form className="od-login-form" noValidate onSubmit={(e) => { e.preventDefault(); if (!busy) send(); }}>
        <label htmlFor="od-email">{labels.email}</label>
        <input id="od-email" type="email" name="email" inputMode="email" autoComplete="email" dir="ltr" placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input type="text" name="website" tabIndex={-1} autoComplete="off" value={hp} onChange={(e) => setHp(e.target.value)} className="od-hp" aria-hidden />
        {error && <p className="od-login-err" role="alert">{error}</p>}
        <button type="submit" className="od-login-submit" disabled={busy}>{busy ? "…" : labels.send}</button>
      </form>
    );
  return (
    <form className="od-login-form" noValidate onSubmit={(e) => { e.preventDefault(); if (!busy) verify(code); }}>
      <p className="od-login-sent" role="status">{labels.sent.replace("{email}", email.trim())}</p>
      <label htmlFor="od-code">{labels.code}</label>
      <input
        id="od-code" ref={codeRef} className="od-login-code" type="text" name="code" inputMode="numeric" autoComplete="one-time-code" dir="ltr" maxLength={6} placeholder="••••••"
        value={code}
        onChange={(e) => {
          const v = e.target.value.replace(/\D/g, "").slice(0, 6);
          setCode(v);
          if (v.length === 6 && v !== code && !busy) verify(v);
        }}
      />
      {error && <p className="od-login-err" role="alert">{error}</p>}
      <button type="submit" className="od-login-submit" disabled={busy}>{busy ? "…" : labels.verify}</button>
      <div className="od-login-links">
        <button type="button" onClick={() => { setStep("email"); setError(""); }}>{labels.change}</button>
        <button type="button" disabled={wait > 0 || busy} onClick={send}>{labels.resend}{wait > 0 ? ` (${wait})` : ""}</button>
      </div>
    </form>
  );
}
