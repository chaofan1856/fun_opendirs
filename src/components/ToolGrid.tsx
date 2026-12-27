import { Col, Empty, Row } from "antd";
import type { ReactNode } from "react";
import type { ToolCardDTO } from "@/lib/queries";
import type { Locale } from "@/lib/site";
import ToolCard from "./ToolCard";

/**
 * Responsive grid. `insert` lets a page place sponsored cards at fixed positions (e.g. 3rd and 10th)
 * so ads are predictable and capped instead of sprinkled everywhere.
 */
export default function ToolGrid({
  tools,
  locale,
  insert = {},
  emptyText,
  scroll = false,
}: {
  tools: ToolCardDTO[];
  locale: Locale;
  insert?: Record<number, ReactNode>;
  emptyText?: string;
  /** Phones: show the cards as one horizontally swipeable row instead of a long column. */
  scroll?: boolean;
}) {
  if (!tools.length) return <Empty description={emptyText} style={{ padding: 48 }} />;
  const cells: ReactNode[] = [];
  tools.forEach((t, i) => {
    if (insert[i])
      cells.push(
        <Col key={`ad-${i}`} xs={24} sm={12} lg={8} xl={6}>
          {insert[i]}
        </Col>,
      );
    cells.push(
      <Col key={t.id} xs={24} sm={12} lg={8} xl={6}>
        <ToolCard tool={t} locale={locale} />
      </Col>,
    );
  });
  return <Row gutter={[12, 12]} className={scroll ? "od-hscroll" : undefined}>{cells}</Row>;
}
