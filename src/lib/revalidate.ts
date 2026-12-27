import "server-only";
import { revalidatePath } from "next/cache";
import { LOCALES } from "./site";
import { toolPaths } from "./url";

/**
 * Drops the cached pages of a tool in every language. Call it whenever a tool is created, published or
 * renamed: a URL requested before the tool existed is cached as a 404 (ISR), and without this it keeps
 * answering 404 to visitors and crawlers until the cache expires.
 * Outside a request (CLI scripts) Next has no cache to touch; the pages refresh on their own (10 min).
 */
export function refreshToolPages(slug: string) {
  try {
    for (const p of toolPaths(slug, LOCALES)) revalidatePath(p);
  } catch {
    // not inside a Next.js request
  }
}
