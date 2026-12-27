"use client";

import { Alert, Button, Form, Input, Radio } from "antd";
import { useState } from "react";

export type SubmitLabels = { url: string; email: string; note: string; send: string; done: string };
/** The paid verified-listing option; absent when it is switched off in the admin. */
export type FastTrack = { price: string; title: string; free: string; freeSub: string; fast: string; fastSub: string; pay: string; done: string };

export default function SubmitForm({ labels, fast }: { labels: SubmitLabels; fast?: FastTrack }) {
  const [state, setState] = useState<{ ok?: boolean; msg?: string; payUrl?: string }>({});
  const [loading, setLoading] = useState(false);
  const [form] = Form.useForm();
  const plan = Form.useWatch("plan", form);
  return (
    <>
      {state.msg && <Alert type={state.ok ? "success" : "error"} title={state.msg} showIcon style={{ marginBottom: 16 }} />}
      {state.payUrl && fast && (
        <Button type="primary" size="large" className="wm-grad-btn" href={state.payUrl} target="_blank" rel="noopener" style={{ marginBottom: 20 }}>
          {fast.pay}
        </Button>
      )}
      <Form
        form={form}
        layout="vertical"
        size="large"
        initialValues={{ plan: "free" }}
        onFinish={async (v) => {
          setLoading(true);
          const res = await fetch("/api/submit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(v) });
          const j = await res.json().catch(() => ({}));
          setLoading(false);
          if (!res.ok) return setState({ ok: false, msg: j.error || "Error" });
          setState(j.payUrl && fast ? { ok: true, msg: fast.done, payUrl: j.payUrl } : { ok: true, msg: labels.done });
        }}
      >
        {fast && (
          <Form.Item name="plan" label={fast.title}>
            <Radio.Group className="od-plan">
              <Radio value="free" className="od-plan-opt">
                <b>{fast.free}</b>
                <span>{fast.freeSub}</span>
              </Radio>
              <Radio value="fast" className="od-plan-opt">
                <b>{fast.fast}</b>
                <span>{fast.fastSub}</span>
              </Radio>
            </Radio.Group>
          </Form.Item>
        )}
        <Form.Item name="url" label={labels.url} rules={[{ required: true }, { type: "url", warningOnly: true }]}>
          <Input placeholder="https://example.com" inputMode="url" />
        </Form.Item>
        <Form.Item name="email" label={labels.email} rules={[{ type: "email" }, ...(plan === "fast" ? [{ required: true }] : [])]}>
          <Input placeholder="you@example.com" />
        </Form.Item>
        <Form.Item name="note" label={labels.note}>
          <Input.TextArea rows={3} maxLength={500} showCount />
        </Form.Item>
        <Form.Item name="website" hidden>
          <Input tabIndex={-1} autoComplete="off" />
        </Form.Item>
        <Button type="primary" htmlType="submit" loading={loading}>
          {labels.send}
        </Button>
      </Form>
    </>
  );
}
