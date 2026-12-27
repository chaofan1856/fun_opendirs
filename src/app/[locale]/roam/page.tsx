import Roam from "@/components/Roam";
import { getDict } from "@/lib/i18n";
import { buildMetadata } from "@/lib/seo";
import { SITE_NAME, type Locale } from "@/lib/site";

export const revalidate = 86400;
type P = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: P) {
  const { locale } = await params;
  const d = getDict(locale);
  return buildMetadata({ locale, path: "/roam", title: `${d.roam} - ${SITE_NAME}`, description: d.siteDescription });
}

export default async function RoamPage({ params }: P) {
  const { locale } = await params;
  return (
    <div className="wm-container">
      <Roam locale={locale} />
    </div>
  );
}
