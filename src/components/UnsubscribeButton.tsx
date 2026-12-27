"use client";

import { Button } from "antd";
import { useState } from "react";

export default function UnsubscribeButton({ token, label, done }: { token: string; label: string; done: string }) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  if (state === "done") return <p style={{ fontWeight: 600 }}>✓ {done}</p>;
  return (
    <Button
      danger
      size="large"
      loading={state === "busy"}
      onClick={async () => {
        setState("busy");
        const r = await fetch(`/api/newsletter/unsubscribe?token=${encodeURIComponent(token)}`, { method: "POST" }).catch(() => null);
        setState(r?.ok ? "done" : "error");
      }}
    >
      {label}
    </Button>
  );
}
