"use client";

import { AppstoreOutlined, HomeOutlined, PlusCircleOutlined, UnorderedListOutlined } from "@ant-design/icons";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Locale } from "@/lib/site";
import { Shuffle } from "./Shuffle";

type Labels = { home: string; browse: string; roam: string; hubs: string; submit: string };

/** App-style bottom navigation for phones (hidden from 768px up). */
export default function MobileTabBar({ locale, labels }: { locale: Locale; labels: Labels }) {
  const path = usePathname() || "";
  const rest = path.replace(new RegExp(`^/${locale}`), "") || "/";
  const is = (p: string) => (p === "/" ? rest === "/" : rest === p || rest.startsWith(p + "/"));
  const items = [
    { href: `/${locale}`, label: labels.home, icon: <HomeOutlined />, active: is("/") },
    { href: `/${locale}/browse`, label: labels.browse, icon: <AppstoreOutlined />, active: is("/browse") || is("/categories") || is("/category") || is("/sites") },
    { href: `/${locale}/roam`, label: labels.roam, icon: <Shuffle size={20} />, active: is("/roam"), mid: true },
    { href: `/${locale}/lists`, label: labels.hubs, icon: <UnorderedListOutlined />, active: is("/lists") },
    { href: `/${locale}/submit`, label: labels.submit, icon: <PlusCircleOutlined />, active: is("/submit") },
  ];
  return (
    <nav className="od-tabbar" aria-label="mobile">
      {items.map((it) => (
        <Link key={it.href} href={it.href} className={`od-tab${it.active ? " active" : ""}${it.mid ? " od-tab-center" : ""}`} aria-current={it.active ? "page" : undefined}>
          <span className="od-tab-icon">{it.icon}</span>
          <span className="od-tab-label">{it.label}</span>
        </Link>
      ))}
    </nav>
  );
}
