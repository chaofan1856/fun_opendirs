import { getDict } from "@/lib/i18n";
import { buildMetadata } from "@/lib/seo";
import type { Locale } from "@/lib/site";

type P = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: P) {
  const { locale } = await params;
  const d = getDict(locale);
  return buildMetadata({ locale, path: "/about", title: d.aboutMetaTitle, description: d.aboutMetaDesc });
}

export default async function AboutPage({ params }: P) {
  const { locale } = await params;
  const d = getDict(locale);
  return (
    <div className="wm-container" style={{ paddingTop: 32, maxWidth: 860 }}>
      <h1 className="wm-h1">{d.aboutTitle}</h1>
      <p className="wm-muted" style={{ fontSize: 16 }}>{d.aboutMetaDesc}</p>
      {d.aboutSections.map(([h, p]) => (
        <section key={h} className="wm-panel wm-reveal">
          <h2>{h}</h2>
          <p style={{ lineHeight: 1.8, margin: 0 }}>{p}</p>
        </section>
      ))}
    </div>
  );
}
