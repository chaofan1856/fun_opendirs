"use client";

import { UserOutlined } from "@ant-design/icons";
import { useSyncExternalStore } from "react";
import type { Locale } from "@/lib/site";

/**
 * Header link: "Sign in" or "Account". Pages are static, so the state comes from the readable od_in cookie
 * (HINT_COOKIE in src/lib/members.ts). It only picks the label; the server checks the real session.
 */
export default function AccountButton({ locale, signIn, account }: { locale: Locale; signIn: string; account: string }) {
  const signedIn = useSyncExternalStore(
    () => () => {},
    () => /(?:^|;\s*)od_in=1/.test(document.cookie),
    () => false,
  );
  const label = signedIn ? account : signIn;
  return (
    <a
      href={`/${locale}/${signedIn ? "account" : "login"}`}
      rel="nofollow"
      className="od-account-btn"
      aria-label={label}
      title={label}
      onClick={(e) => {
        // come back to this page after signing in (kept out of the href so crawlers do not see endless URLs)
        if (signedIn || e.metaKey || e.ctrlKey || e.shiftKey || /\/(login|account)$/.test(location.pathname)) return;
        e.preventDefault();
        location.assign(`/${locale}/login?next=${encodeURIComponent(location.pathname + location.search)}`);
      }}
    >
      <UserOutlined /> <span>{label}</span>
    </a>
  );
}
