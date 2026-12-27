"use client";

import { ExportOutlined } from "@ant-design/icons";
import { useEffect, useState } from "react";
import { ToolLogo } from "./ToolCard";

/**
 * Phones only: once the hero's "Visit website" button scrolls out of view, a slim bar with the tool's
 * name and the button stays above the bottom tab bar.
 */
export default function StickyVisit({ toolId, name, logo, href, label, rel = "noopener" }: { toolId: number; name: string; logo: string | null; href: string; label: string; rel?: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const el = document.querySelector(".wm-detail-hero");
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setShow(!e.isIntersecting && e.boundingClientRect.top < 0));
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div className={`od-sticky-visit${show ? " show" : ""}`} aria-hidden={!show}>
      <ToolLogo name={name} src={logo} size={32} className="od-sticky-logo" />
      <b>{name}</b>
      <a href={href} target="_blank" rel={rel} tabIndex={show ? 0 : -1} onClick={() => navigator.sendBeacon?.(`/api/track/click/${toolId}`)}>
        {label} <ExportOutlined />
      </a>
    </div>
  );
}
