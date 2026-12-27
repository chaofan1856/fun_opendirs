import { Button, Result } from "antd";
import type { Metadata } from "next";

// Next adds noindex to 404 responses itself
export const metadata: Metadata = { title: { absolute: "Page not found | opendirs fun" } };

export default function NotFound() {
  return (
    <div className="wm-container" style={{ padding: "60px 16px" }}>
      <Result status="404" title="404" subTitle="Page not found" extra={<Button type="primary" className="wm-grad-btn" href="/">Home</Button>} />
    </div>
  );
}
