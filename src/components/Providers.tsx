"use client";

import { AntdRegistry } from "@ant-design/nextjs-registry";
import { App, ConfigProvider } from "antd";
import type { Locale as AntdLocale } from "antd/es/locale";
import enUS from "antd/locale/en_US";
import { useEffect, useState, type ReactNode } from "react";
import { Spotlight } from "./Effects";

// Ant Design's own UI strings (pagination, empty states, date pickers). Loaded on demand so
// only the active language ships to the browser.
const ANTD: Record<string, () => Promise<{ default: AntdLocale }>> = {
  zh: () => import("antd/locale/zh_CN"),
  es: () => import("antd/locale/es_ES"),
  hi: () => import("antd/locale/hi_IN"),
  ar: () => import("antd/locale/ar_EG"),
  fr: () => import("antd/locale/fr_FR"),
  bn: () => import("antd/locale/bn_BD"),
  pt: () => import("antd/locale/pt_BR"),
  ru: () => import("antd/locale/ru_RU"),
  id: () => import("antd/locale/id_ID"),
  ja: () => import("antd/locale/ja_JP"),
  ko: () => import("antd/locale/ko_KR"),
  vi: () => import("antd/locale/vi_VN"),
};

export default function Providers({ locale, dir = "ltr", children }: { locale: string; dir?: "ltr" | "rtl"; children: ReactNode }) {
  const [antdLocale, setAntdLocale] = useState<AntdLocale>(enUS);
  useEffect(() => {
    let live = true;
    const load = ANTD[locale];
    if (load) load().then((m) => live && setAntdLocale(m.default));
    else setAntdLocale(enUS);
    return () => {
      live = false;
    };
  }, [locale]);

  return (
    <AntdRegistry>
      <ConfigProvider
        locale={antdLocale}
        direction={dir}
        theme={{
          cssVar: { key: "wm" },
          token: {
            colorPrimary: "#4f46e5",
            colorInfo: "#4f46e5",
            borderRadius: 12,
            colorBorderSecondary: "#e6e8f0",
            fontFamily: "inherit",
            controlHeightLG: 46,
          },
          components: {
            Card: { paddingLG: 20 },
            Segmented: { itemSelectedBg: "#ffffff", trackBg: "rgba(79,70,229,0.08)" },
          },
        }}
      >
        <App>
          <Spotlight />
          {children}
        </App>
      </ConfigProvider>
    </AntdRegistry>
  );
}
