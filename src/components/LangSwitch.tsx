"use client";

import { GlobalOutlined } from "@ant-design/icons";
import { Dropdown } from "antd";
import { usePathname } from "next/navigation";
import { LOCALES, LOCALE_META, type Locale } from "@/lib/site";

const LOCALE_RE = new RegExp(`^/(${LOCALES.join("|")})(?=/|$)`);

export default function LangSwitch({ locale }: { locale: Locale }) {
  const pathname = usePathname() || "/";
  const swap = (l: string) => (LOCALE_RE.test(pathname) ? pathname.replace(LOCALE_RE, "/" + l) : `/${l}`);
  return (
    <Dropdown
      trigger={["click", "hover"]}
      menu={{
        selectedKeys: [locale],
        style: { maxHeight: 420, overflowY: "auto" },
        items: LOCALES.map((k) => ({
          key: k,
          label: (
            <a href={swap(k)} hrefLang={LOCALE_META[k].hreflang} lang={k} dir={LOCALE_META[k].dir} style={{ display: "flex", justifyContent: "space-between", gap: 16 }}>
              <span>{LOCALE_META[k].name}</span>
              <span style={{ color: "#94a3b8", fontSize: 12 }}>{k.toUpperCase()}</span>
            </a>
          ),
        })),
      }}
    >
      <button type="button" aria-label="Language" className="od-lang-btn" style={{ display: "flex", gap: 6, alignItems: "center", whiteSpace: "nowrap", background: "none", border: "1px solid #e6e8f0", borderRadius: 999, padding: "6px 12px", cursor: "pointer", fontSize: 14, color: "inherit" }}>
        <GlobalOutlined /> <span className="od-lang-name">{LOCALE_META[locale].name}</span><span className="od-lang-code">{locale.toUpperCase()}</span>
      </button>
    </Dropdown>
  );
}
