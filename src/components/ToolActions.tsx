"use client";

import { ExportOutlined, GithubOutlined } from "@ant-design/icons";
import { App, Button, Form, Input, Rate } from "antd";
import { useEffect, useState } from "react";

/** Counts a page view once per tab session (no cookies, no third-party analytics). */
export function ViewTracker({ toolId }: { toolId: number }) {
  useEffect(() => {
    const k = `wm_v_${toolId}`;
    try {
      if (sessionStorage.getItem(k)) return;
      sessionStorage.setItem(k, "1");
    } catch {}
    navigator.sendBeacon?.(`/api/track/view/${toolId}`);
  }, [toolId]);
  return null;
}

/** Organic outbound link: plain followed link (no paid relationship), click counted via beacon. */
export function VisitButton({ toolId, href, label, rel = "noopener" }: { toolId: number; href: string; label: string; rel?: string }) {
  return (
    <Button
      type="primary"
      size="large"
      className="wm-grad-btn"
      href={href}
      target="_blank"
      rel={rel}
      icon={<ExportOutlined />}
      iconPlacement="end"
      onClick={() => navigator.sendBeacon?.(`/api/track/click/${toolId}`)}
    >
      {label}
    </Button>
  );
}

/** Link to an open-source tool's repository, shown next to the visit button. */
export function GithubButton({ href }: { href: string }) {
  return (
    <Button size="large" href={href} target="_blank" rel="noopener nofollow" icon={<GithubOutlined />} aria-label="GitHub">
      GitHub
    </Button>
  );
}

export function ReviewForm({
  toolId,
  labels,
}: {
  toolId: number;
  labels: { writeReview: string; yourName: string; rating: string; content: string; send: string; reviewThanks: string; error: string; rate: string };
}) {
  const { message } = App.useApp();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  if (!open) return <Button onClick={() => setOpen(true)}>{labels.writeReview}</Button>;
  return (
    <Form
      layout="vertical"
      style={{ maxWidth: 560 }}
      onFinish={async (v) => {
        setLoading(true);
        const res = await fetch("/api/reviews", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...v, toolId }) }).catch(() => null);
        setLoading(false);
        if (res?.ok) {
          message.success(labels.reviewThanks);
          setOpen(false);
        } else message.error(res?.status === 429 ? labels.rate : labels.error);
      }}
    >
      <Form.Item name="rating" label={labels.rating} rules={[{ required: true }]}>
        <Rate />
      </Form.Item>
      <Form.Item name="authorName" label={labels.yourName} rules={[{ required: true, max: 40 }]}>
        <Input />
      </Form.Item>
      <Form.Item name="content" label={labels.content} rules={[{ required: true, min: 10, max: 2000 }]}>
        <Input.TextArea rows={4} showCount maxLength={2000} />
      </Form.Item>
      {/* honeypot: bots fill every field */}
      <Form.Item name="website" hidden>
        <Input tabIndex={-1} autoComplete="off" />
      </Form.Item>
      <Button type="primary" htmlType="submit" loading={loading}>
        {labels.send}
      </Button>
    </Form>
  );
}
