import type { Metadata } from "next";
import type { ReactNode } from "react";
import "../globals.css";
import Providers from "@/components/Providers";

export const metadata: Metadata = { title: "Admin · opendirs fun", robots: { index: false, follow: false } };

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        <Providers locale="zh">{children}</Providers>
      </body>
    </html>
  );
}
