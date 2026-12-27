"use client";

import { FilterOutlined } from "@ant-design/icons";
import { Badge, Button, Checkbox, Drawer, Flex, Segmented } from "antd";
import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { MINUTES, MOODS } from "@/lib/fun";
import { getDict } from "@/lib/i18n";
import type { Locale } from "@/lib/site";

const KEYS = ["t", "mood", "quiet", "easy"];

/**
 * Filters live in the query string so every state is linkable. Filtered URLs are rendered
 * noindex with a canonical to the clean listing, which avoids the faceted-navigation crawl trap.
 */
export default function FilterBar({ locale, total, defaultSort = "popular" }: { locale: Locale; total: number; defaultSort?: "popular" | "new" }) {
  const d = getDict(locale);
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();

  const go = (next: URLSearchParams) => {
    next.delete("page");
    const s = next.toString();
    router.push(s ? `${pathname}?${s}` : pathname, { scroll: false });
  };
  const set = (k: string, v: string | null) => {
    const next = new URLSearchParams(sp.toString());
    if (v) next.set(k, v);
    else next.delete(k);
    go(next);
  };
  const clear = () => {
    const next = new URLSearchParams(sp.toString());
    for (const k of KEYS) next.delete(k);
    go(next);
  };
  const active = KEYS.filter((k) => sp.get(k)).length;
  // a second click on the chosen chip clears it
  const chips = (k: string, label: string, options: { value: string; label: string }[]) => (
    <div className="fun-filter-row" role="group" aria-label={label}>
      <span className="fun-filter-label">{label}</span>
      <div className="fun-filter-opts">
        {options.map((o) => {
          const on = sp.get(k) === o.value;
          return <button key={o.value} type="button" className={`fun-chip fun-chip-sm${on ? " on" : ""}`} aria-pressed={on} onClick={() => set(k, on ? null : o.value)}>{o.label}</button>;
        })}
      </div>
    </div>
  );
  const flag = (k: string, label: string) => (
    <Checkbox checked={sp.get(k) === "1"} onChange={(e) => set(k, e.target.checked ? "1" : null)}>{label}</Checkbox>
  );
  const controls = (
    <div className="fun-filter-stack">
      {chips("t", d.filterTime, MINUTES.map((m) => ({ value: String(m), label: d.times[m] })))}
      {chips("mood", d.filterMood, MOODS.map((m) => ({ value: m, label: d.moods[m] })))}
      <Flex wrap gap="8px 20px" className="fun-filter-flags">
        {flag("quiet", d.quietOnly)}
        {flag("easy", d.easyOnly)}
      </Flex>
    </div>
  );
  const sortControl = (
    <Segmented
      value={sp.get("sort") || defaultSort}
      onChange={(v) => set("sort", v === defaultSort ? null : String(v))}
      options={[
        { value: "popular", label: d.sortPopular },
        { value: "new", label: d.sortNew },
        { value: "name", label: d.sortName },
      ]}
    />
  );
  const count = <span className="wm-muted" style={{ fontSize: 13 }}>{d.results.replace("{n}", String(total))}</span>;

  return (
    <>
      <div className="wm-filters fun-filters od-desktop-only">
        {controls}
        <Flex gap={12} align="center" className="fun-filter-side">
          {active > 0 && <Button type="link" size="small" onClick={clear}>{d.clearAll}</Button>}
          {count}
          {sortControl}
        </Flex>
      </div>

      {/* phones: one compact row; the filters open in a bottom sheet */}
      <div className="od-mfilters od-mobile-only">
        <Badge count={active} size="small" color="#4f46e5">
          <Button icon={<FilterOutlined />} onClick={() => setOpen(true)}>{d.filters}</Button>
        </Badge>
        {count}
        <div className="od-mfilters-sort">{sortControl}</div>
      </div>
      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        placement="bottom"
        size="auto"
        title={d.filters}
        className="od-filter-drawer"
        extra={active > 0 ? <Button type="link" onClick={clear}>{d.clearAll}</Button> : null}
        footer={<Button type="primary" block size="large" onClick={() => setOpen(false)}>{d.showResults.replace("{n}", String(total))}</Button>}
      >
        {controls}
      </Drawer>
    </>
  );
}
