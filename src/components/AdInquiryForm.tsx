"use client";

import { Alert, Button, Col, Form, Input, Row, Select } from "antd";
import { useState } from "react";

type Labels = {
  product: string; url: string; placement: string; unsure: string; budget: string; email: string; telegram: string;
  contactHint: string; note: string; send: string; done: string;
};

export default function AdInquiryForm({ locale, placements, labels }: { locale: string; placements: { key: string; name: string; price: string }[]; labels: Labels }) {
  const [form] = Form.useForm();
  const [state, setState] = useState<{ ok?: boolean; msg?: string }>({});
  const [loading, setLoading] = useState(false);
  if (state.ok) return <Alert type="success" showIcon title={labels.done} />;
  return (
    <>
      {state.msg && <Alert type="error" title={state.msg} showIcon style={{ marginBottom: 16 }} />}
      <Form
        form={form}
        layout="vertical"
        size="large"
        requiredMark={false}
        onFinish={async (v) => {
          setLoading(true);
          const res = await fetch("/api/ad-inquiry", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...v, locale }) });
          const j = await res.json().catch(() => ({}));
          setLoading(false);
          setState(res.ok ? { ok: true } : { ok: false, msg: j.error || "Error" });
        }}
      >
        <Row gutter={12}>
          <Col xs={24} sm={12}>
            <Form.Item name="company" label={labels.product} rules={[{ required: true, max: 120 }]}>
              <Input autoComplete="organization" />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12}>
            <Form.Item name="url" label={labels.url} rules={[{ required: true, max: 500 }]}>
              <Input placeholder="https://example.com" inputMode="url" autoComplete="url" />
            </Form.Item>
          </Col>
        </Row>
        <Form.Item name="placementKey" label={labels.placement} initialValue="">
          <Select
            options={[
              { value: "", label: labels.unsure },
              ...placements.map((p) => ({ value: p.key, label: p.price ? `${p.name} · ${p.price}` : p.name })),
            ]}
          />
        </Form.Item>
        <Form.Item name="budget" label={labels.budget} rules={[{ max: 300 }]}>
          <Input />
        </Form.Item>
        <Row gutter={12}>
          <Col xs={24} sm={12}>
            <Form.Item
              name="email"
              label={labels.email}
              dependencies={["telegram"]}
              rules={[
                { type: "email" },
                ({ getFieldValue }) => ({
                  validator: (_, v) => (v || getFieldValue("telegram") ? Promise.resolve() : Promise.reject(new Error(labels.contactHint))),
                }),
              ]}
            >
              <Input placeholder="you@example.com" inputMode="email" autoComplete="email" />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12}>
            <Form.Item name="telegram" label={labels.telegram} rules={[{ max: 100 }]}>
              <Input placeholder="@username" />
            </Form.Item>
          </Col>
        </Row>
        <Form.Item name="note" label={labels.note}>
          <Input.TextArea rows={3} maxLength={1000} showCount />
        </Form.Item>
        <Form.Item name="website" hidden>
          <Input tabIndex={-1} autoComplete="off" />
        </Form.Item>
        <Button type="primary" htmlType="submit" loading={loading} size="large" className="wm-grad-btn">
          {labels.send}
        </Button>
      </Form>
    </>
  );
}
