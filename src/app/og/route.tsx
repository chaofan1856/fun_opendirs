import { ImageResponse } from "next/og";

export const revalidate = 86400;

/** Default social share image (1200x630) with the opendirs fun mark. Latin text only so no extra fonts are needed. */
export function GET() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: 80,
          background: "linear-gradient(135deg, #0b1020 0%, #1e1b4b 55%, #083344 100%)",
          color: "#fff",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 28 }}>
          <svg width="120" height="120" viewBox="0 0 64 64">
            <defs>
              <linearGradient id="b" x1="4" y1="2" x2="60" y2="62" gradientUnits="userSpaceOnUse">
                <stop offset="0" stopColor="#4f46e5" />
                <stop offset=".55" stopColor="#9333ea" />
                <stop offset="1" stopColor="#f0507a" />
              </linearGradient>
            </defs>
            <rect width="64" height="64" rx="16" fill="url(#b)" />
            <path d="M11 22a4 4 0 0 1 4-4h9.6a3 3 0 0 1 2.3 1.1l2.5 2.9H46a4 4 0 0 1 4 4v20H11z" fill="#fff" fillOpacity=".5" />
            <path d="M18 29.5h36.2a2 2 0 0 1 1.9 2.6l-4.5 14.3a4 4 0 0 1-3.8 2.6H13.6a2 2 0 0 1-1.9-2.6l4.4-15.4A2 2 0 0 1 18 29.5z" fill="#fff" />
            <path d="M28 35v2M40 35v2M27 41c3 4 11 4 14 0" stroke="#7c3aed" strokeWidth="3" strokeLinecap="round" />
          </svg>
          <div style={{ display: "flex", fontSize: 96, fontWeight: 800, letterSpacing: -4 }}>
            <span>open</span>
            <span style={{ color: "#c4b5fd" }}>dirs</span>
            <span style={{ color: "#f9a8d4", marginLeft: 24 }}>fun</span>
          </div>
        </div>
        <div style={{ display: "flex", fontSize: 44, marginTop: 40, color: "#c7d2fe", fontWeight: 600 }}>Go somewhere fun on the web</div>
        <div style={{ display: "flex", fontSize: 28, marginTop: 16, color: "#94a3b8" }}>Free to enjoy · Hand-picked · 13 languages</div>
      </div>
    ),
    { width: 1200, height: 630 },
  );
}
