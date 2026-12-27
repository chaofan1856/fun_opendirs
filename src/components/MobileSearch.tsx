"use client";

import { SearchOutlined } from "@ant-design/icons";
import { Drawer } from "antd";
import { useState } from "react";
import SearchBox from "./SearchBox";

/** Search icon for phones: opens a top sheet with the search field focused. */
export default function MobileSearch({ locale, placeholder, label }: { locale: string; placeholder: string; label: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="od-icon-btn od-mobile-only" aria-label={label} onClick={() => setOpen(true)}>
        <SearchOutlined />
      </button>
      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        placement="top"
        size="auto"
        closable={false}
        destroyOnHidden
        styles={{ body: { padding: "14px 16px" } }}
        afterOpenChange={(o) => o && (document.querySelector<HTMLInputElement>(".od-msearch input")?.focus())}
      >
        <div className="od-msearch">
          <SearchBox locale={locale} placeholder={placeholder} size="large" />
        </div>
      </Drawer>
    </>
  );
}
