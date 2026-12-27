import { Col, Row } from "antd";
import CategoryCard from "@/components/CategoryCard";
import JsonLd from "@/components/JsonLd";
import { getDict, ts } from "@/lib/i18n";
import { getCategories } from "@/lib/queries";
import { breadcrumbJsonLd, buildMetadata, itemListJsonLd } from "@/lib/seo";
import type { Locale } from "@/lib/site";

export const revalidate = 600;
type P = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: P) {
  const { locale } = await params;
  const d = getDict(locale);
  return buildMetadata({ locale, path: "/categories", title: d.allCategoriesTitle, description: d.siteDescription });
}

export default async function CategoriesPage({ params }: P) {
  const { locale } = await params;
  const d = getDict(locale);
  const cats = (await getCategories()).filter((c) => c.count > 0);
  return (
    <div className="wm-container" style={{ paddingTop: 32 }}>
      <JsonLd
        data={[
          breadcrumbJsonLd([{ name: d.home, path: `/${locale}` }, { name: d.categories, path: `/${locale}/categories` }]),
          itemListJsonLd(d.categories, cats.map((c) => ({ name: ts(c.name, locale), path: `/${locale}/category/${c.slug}` }))),
        ]}
      />
      <h1 className="wm-h1">{d.allCategoriesTitle}</h1>
      <p className="wm-muted" style={{ fontSize: 16, maxWidth: 820 }}>{d.siteDescription}</p>
      <Row gutter={[16, 16]} style={{ marginTop: 24 }}>
        {cats.map((c) => (
          <Col key={c.slug} xs={24} sm={12} lg={8}>
            <CategoryCard cat={c} locale={locale} full />
          </Col>
        ))}
      </Row>
    </div>
  );
}
