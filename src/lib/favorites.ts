// Saved tools: groups, sharing, and what the account page shows.
import "server-only";
import { randomBytes } from "node:crypto";
import { prisma } from "./db";
import { toCard, toolCardSelect } from "./queries";

const MAX_FAVORITES = 500;
const MAX_LISTS = 30;

export class LimitError extends Error {}

export async function setFavorite(userId: number, toolId: number, on: boolean) {
  if (on) {
    const tool = await prisma.tool.findFirst({ where: { id: toolId, status: "PUBLISHED" }, select: { id: true } });
    if (!tool) return;
    if ((await prisma.favorite.count({ where: { userId } })) >= MAX_FAVORITES) throw new LimitError();
    await prisma.favorite.createMany({ data: { userId, toolId }, skipDuplicates: true });
  } else await prisma.favorite.deleteMany({ where: { userId, toolId } });
  // raw SQL: a save must not touch the tool's updatedAt (shown as "last verified" and used in the sitemap)
  await prisma.$executeRaw`UPDATE "Tool" SET saves = (SELECT count(*)::int FROM "Favorite" WHERE "toolId" = ${toolId}) WHERE id = ${toolId}`;
}

/** Moves a saved tool into one of the member's own groups, or out of any group (null). */
export async function moveFavorite(userId: number, toolId: number, listId: number | null) {
  if (listId !== null && !(await prisma.favoriteList.count({ where: { id: listId, userId } }))) return;
  await prisma.favorite.updateMany({ where: { userId, toolId }, data: { listId } });
}

export async function createList(userId: number, name: string) {
  if ((await prisma.favoriteList.count({ where: { userId } })) >= MAX_LISTS) throw new LimitError();
  await prisma.favoriteList.create({ data: { userId, name } });
}
export async function deleteList(userId: number, id: number) {
  await prisma.favoriteList.deleteMany({ where: { id, userId } });
}
/** Turning sharing off kills the old link; turning it on again makes a new one. */
export async function shareList(userId: number, id: number, on: boolean) {
  await prisma.favoriteList.updateMany({
    where: { id, userId, shareToken: on ? null : { not: null } },
    data: { shareToken: on ? randomBytes(12).toString("base64url") : null },
  });
}

export async function accountFavorites(userId: number) {
  const [lists, rows] = await Promise.all([
    prisma.favoriteList.findMany({ where: { userId }, orderBy: { id: "asc" }, select: { id: true, name: true, shareToken: true } }),
    prisma.favorite.findMany({
      where: { userId, tool: { status: "PUBLISHED" } },
      orderBy: { createdAt: "desc" },
      select: { listId: true, tool: { select: toolCardSelect } },
    }),
  ]);
  return { lists, items: rows.map((r) => ({ listId: r.listId, tool: toCard(r.tool) })) };
}

export async function sharedList(token: string) {
  const list = await prisma.favoriteList.findUnique({
    where: { shareToken: token },
    select: {
      name: true,
      user: { select: { blocked: true } },
      favorites: { where: { tool: { status: "PUBLISHED" } }, orderBy: { createdAt: "desc" }, select: { tool: { select: toolCardSelect } } },
    },
  });
  return list && !list.user.blocked ? { name: list.name, tools: list.favorites.map((f) => toCard(f.tool)) } : null;
}
