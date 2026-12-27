import "server-only";
import { prisma } from "./db";

/**
 * Average rating and count of a tool, from its approved reviews. Raw SQL, because a review must not touch the tool's
 * updatedAt (shown as "last verified" and used in the sitemap).
 */
export async function recomputeRating(toolId: number) {
  const agg = await prisma.review.aggregate({ where: { toolId, status: "APPROVED" }, _avg: { rating: true }, _count: true });
  await prisma.$executeRaw`UPDATE "Tool" SET "ratingAvg" = ${agg._avg.rating ?? 0}, "ratingCount" = ${agg._count} WHERE id = ${toolId}`;
}
