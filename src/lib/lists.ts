import "server-only";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import { prisma } from "./db";
import { CATALOG_TAG, toCard, toolCardSelect, type ToolCardDTO } from "./queries";

/**
 * Industry hubs are curated: editors pick each group's tools from the catalog in the admin console.
 * Only published tools are shown; a tool that goes offline disappears from the page but stays in the
 * group, so it comes back if it is republished.
 */

/** Hubs for the header menu, footer and the /lists index (enabled only), with their distinct published tool counts. */
export const getHubs = cache(unstable_cache(async () => {
  const hubs = await prisma.hub.findMany({
    where: { enabled: true },
    orderBy: [{ sort: "asc" }, { id: "asc" }],
    select: { id: true, slug: true, icon: true, hue: true, name: true, tagline: true, showInNav: true, _count: { select: { sections: true } } },
  });
  const counts = await prisma.$queryRaw<{ hubId: number; n: bigint }[]>`
    SELECT s."hubId", count(DISTINCT i."toolId") AS n
    FROM "HubSectionTool" i JOIN "HubSection" s ON s.id = i."sectionId" JOIN "Tool" t ON t.id = i."toolId" AND t.status = 'PUBLISHED'
    GROUP BY s."hubId"`;
  const map = new Map(counts.map((c) => [c.hubId, Number(c.n)]));
  return hubs.map(({ _count, ...h }) => ({ ...h, count: map.get(h.id) ?? 0, sectionCount: _count.sections }));
}, ["hubs"], { revalidate: 300, tags: [CATALOG_TAG] }));

export type HubSectionView = { id: number; name: unknown; tools: ToolCardDTO[]; total: number };

/** A hub with each group's published tools, in the order the editor set. */
export const getHub = cache(async (slug: string) => {
  const hub = await prisma.hub.findUnique({
    where: { slug },
    include: {
      sections: {
        orderBy: [{ sort: "asc" }, { id: "asc" }],
        select: {
          id: true,
          name: true,
          items: { where: { tool: { status: "PUBLISHED" } }, orderBy: [{ sort: "asc" }, { addedAt: "asc" }], select: { tool: { select: toolCardSelect } } },
        },
      },
    },
  });
  if (!hub) return null;
  const sections: HubSectionView[] = hub.sections.map((s) => ({ id: s.id, name: s.name, tools: s.items.map((i) => toCard(i.tool)), total: s.items.length }));
  const toolCount = new Set(sections.flatMap((s) => s.tools.map((t) => t.id))).size;
  return { ...hub, sections, toolCount };
});
