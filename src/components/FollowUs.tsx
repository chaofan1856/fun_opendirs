"use client";

import { HeartOutlined, SendOutlined, XOutlined, YoutubeFilled } from "@ant-design/icons";
import { Drawer, Popover } from "antd";
import { useState, type ReactNode } from "react";
import type { OfficialAccount } from "@/lib/settings";

type Labels = { title: string; sub: string; follow: string };

const BRAND: Record<OfficialAccount["key"], { icon: ReactNode; bg: string; fg: string }> = {
  x: { icon: <XOutlined />, bg: "#0f1419", fg: "#fff" },
  telegram: { icon: <SendOutlined style={{ transform: "rotate(-30deg)" }} />, bg: "#229ed9", fg: "#fff" },
  youtube: { icon: <YoutubeFilled />, bg: "#ff0033", fg: "#fff" },
};

function Panel({ accounts, labels }: { accounts: OfficialAccount[]; labels: Labels }) {
  return (
    <div className="od-follow-panel">
      <div className="od-follow-head">
        <b>{labels.title}</b>
        <span>{labels.sub}</span>
      </div>
      <ul>
        {accounts.map((a) => (
          <li key={a.key}>
            <a href={a.url} target="_blank" rel="noopener me" className="od-follow-row">
              <span className="od-follow-icon" style={{ background: BRAND[a.key].bg, color: BRAND[a.key].fg }}>{BRAND[a.key].icon}</span>
              <span className="od-follow-name">
                <b>{a.name}</b>
                <small dir="ltr">{a.handle}</small>
              </span>
              <span className="od-follow-btn">{labels.follow}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * "Follow us" button in the header: a dropdown on desktop, a bottom sheet on phones.
 * Hidden when no official account is configured in the admin console.
 */
export default function FollowUs({ accounts, labels }: { accounts: OfficialAccount[]; labels: Labels }) {
  const [sheet, setSheet] = useState(false);
  const [pop, setPop] = useState(false);
  if (!accounts.length) return null;
  const isPhone = () => typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches;
  const button = (
    <button
      type="button"
      className="od-follow-trigger"
      aria-haspopup="dialog"
      onClick={() => isPhone() && setSheet(true)}
    >
      <HeartOutlined />
      <span className="od-follow-label">{labels.title}</span>
    </button>
  );
  return (
    <>
      <Popover
        open={pop}
        onOpenChange={(o) => !isPhone() && setPop(o)}
        trigger={["click"]}
        placement="bottomRight"
        arrow={false}
        content={<Panel accounts={accounts} labels={labels} />}
        styles={{ container: { padding: 0, borderRadius: 16 } }}
      >
        {button}
      </Popover>
      <Drawer
        open={sheet}
        onClose={() => setSheet(false)}
        placement="bottom"
        size="auto"
        closable={false}
        className="od-follow-sheet"
        styles={{ body: { padding: 0 } }}
      >
        <Panel accounts={accounts} labels={labels} />
      </Drawer>
    </>
  );
}
