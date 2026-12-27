import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  compress: true,
  // antd ships ESM; transpiling keeps SSR + tree-shaking predictable
  transpilePackages: ["antd", "@ant-design/icons"],
  // Pages and optimized logos are cached in capped memory, never on disk (see cache-handler.cjs): the
  // built-in disk cache grew without limit and filled the shared server's disk.
  cacheHandler: path.join(process.cwd(), "cache-handler.cjs"),
  cacheMaxMemorySize: 0, // the handler above is the only in-memory copy
  // Tool logos are proxied through /_next/image (see logoSrc): keep them a week, they rarely change. Only
  // logo URLs from the database are served (src/proxy.ts), and only at the widths logoSrc asks for.
  images: {
    remotePatterns: [{ protocol: "https", hostname: "**" }],
    minimumCacheTTL: 604800,
    customCacheHandler: true,
    imageSizes: [64, 96, 128, 256, 384],
    deviceSizes: [640],
  },
  async rewrites() {
    return [
      // GEO: every site page has a Markdown twin for AI crawlers, e.g. /en/sites/silk.md
      { source: "/:locale(en|zh|es|hi|ar|fr|bn|pt|ru|id|ja|ko|vi)/sites/:slug.md", destination: "/api/md/:locale/:slug" },
      { source: "/:locale(en|zh|es|hi|ar|fr|bn|pt|ru|id|ja|ko|vi)/blog/:slug.md", destination: "/api/md-post/:locale/:slug" },
      { source: "/favicon.ico", destination: "/icon.svg" },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
