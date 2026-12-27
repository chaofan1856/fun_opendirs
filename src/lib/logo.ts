/**
 * Site icons come from many third-party hosts (and Google's favicon service, which is blocked in mainland China).
 * They are served through this site's own image optimizer instead: one host, cached, resized for 2x screens
 * and converted to WebP/AVIF. SVGs and plain-http URLs are left as they are (the optimizer refuses them).
 */
export function logoSrc(src: string, size: number) {
  if (!/^https:\/\//i.test(src) || /\.svg(\?|$)/i.test(src)) return src;
  const w = [64, 96, 128, 256, 384, 640, 1080].find((x) => x >= size * 2) ?? 1080;
  return `/_next/image?url=${encodeURIComponent(src)}&w=${w}&q=75`;
}
