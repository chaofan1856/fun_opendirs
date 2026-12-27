/**
 * opendirs fun brand mark: the opendirs folder with a smile, on an indigo→purple→pink tile.
 * Pure SVG, no client JS. `id` keeps gradient ids unique when several logos are on one page.
 */
export function LogoMark({ size = 32, id = "od" }: { size?: number; id?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-bg`} x1="4" y1="2" x2="60" y2="62" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#4f46e5" />
          <stop offset="0.55" stopColor="#9333ea" />
          <stop offset="1" stopColor="#f0507a" />
        </linearGradient>
        <radialGradient id={`${id}-shine`} cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(16 8) rotate(45) scale(44)">
          <stop offset="0" stopColor="#fff" stopOpacity="0.35" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill={`url(#${id}-bg)`} />
      <rect width="64" height="64" rx="16" fill={`url(#${id}-shine)`} />
      {/* back of the folder */}
      <path d="M11 22a4 4 0 0 1 4-4h9.6a3 3 0 0 1 2.3 1.1l2.5 2.9H46a4 4 0 0 1 4 4v20H11z" fill="#fff" fillOpacity="0.5" />
      {/* open front flap */}
      <path d="M18 29.5h36.2a2 2 0 0 1 1.9 2.6l-4.5 14.3a4 4 0 0 1-3.8 2.6H13.6a2 2 0 0 1-1.9-2.6l4.4-15.4A2 2 0 0 1 18 29.5z" fill="#fff" />
      {/* smile */}
      <path d="M28 35v2M40 35v2M27 41c3 4 11 4 14 0" stroke="#7c3aed" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export default function Logo({ size = 30, id = "od", wordmark = true, dark = false }: { size?: number; id?: string; wordmark?: boolean; dark?: boolean }) {
  return (
    <span className="od-logo" style={{ gap: Math.round(size * 0.3) }}>
      <LogoMark size={size} id={id} />
      {wordmark && (
        <span className="od-wordmark" style={{ fontSize: Math.round(size * 0.7) }}>
          <span style={{ color: dark ? "#fff" : "var(--wm-text)" }}>open</span>
          <span style={{ color: dark ? "#c7d2fe" : "var(--wm-primary)" }}>dirs</span>
        </span>
      )}
      {wordmark && <span className="fun-logo-tag" style={{ marginInlineStart: -Math.round(size * 0.2), fontSize: Math.max(11, Math.round(size * 0.38)) }}>fun</span>}
    </span>
  );
}
