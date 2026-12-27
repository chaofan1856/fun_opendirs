"use client";

import { LockOutlined } from "@ant-design/icons";
import { App, Button, Card, Form, Input } from "antd";

export default function AdminLogin() {
  const { message } = App.useApp();
  return (
    <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 16 }}>
      <Card title="opendirs fun 后台" style={{ width: 380, maxWidth: "100%" }}>
        <Form
          onFinish={async ({ token }) => {
            const res = await fetch("/api/admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "login", token }) });
            if (res.ok) location.reload();
            else message.error("Token 错误");
          }}
        >
          <Form.Item name="token" rules={[{ required: true, message: "请输入 ADMIN_TOKEN" }]}>
            <Input.Password prefix={<LockOutlined />} placeholder="ADMIN_TOKEN（见 .env）" size="large" />
          </Form.Item>
          <Button type="primary" htmlType="submit" block size="large">
            登录
          </Button>
        </Form>
      </Card>
    </div>
  );
}
