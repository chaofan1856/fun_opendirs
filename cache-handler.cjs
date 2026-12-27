// Next.js server cache (ISR pages, route handlers, optimized logos), kept in memory only and capped in size.
//
// The built-in handler writes every rendered page to .next/server on disk and never deletes one, and the image
// optimizer may grow .next/cache/images to half the free disk. With tens of thousands of tool, alternatives and
// "X vs Y" pages in 13 languages, crawlers filled the shared VPS disk between deploys. Here the least recently
// used entries are dropped instead; a dropped page is simply rendered again on its next visit.
//
// Tag revalidation (revalidatePath / revalidateTag) uses Next's own tag manifest, exactly like the built-in
// handler, so Next's staleness checks keep working unchanged.
const { LRUCache } = require("next/dist/server/lib/lru-cache");
const { tagsManifest } = require("next/dist/server/lib/incremental-cache/tags-manifest.external");

const MB = 1024 * 1024;
const PAGE_CACHE_BYTES = (Number(process.env.PAGE_CACHE_MB) || 256) * MB;
const IMAGE_CACHE_BYTES = (Number(process.env.IMAGE_CACHE_MB) || 64) * MB;

// Byte size of a cached field. V8 may store a string as UTF-16 (2 bytes per char; all 13 locales share one heap),
// so count strings at 2 bytes per char; Buffers report their real byteLength.
const len = (b) => (!b ? 0 : typeof b === "string" ? b.length * 2 : b.byteLength ?? b.length ?? 0);

function sizeOf({ value }, key) {
  let n = 25;
  if (value) {
    switch (value.kind) {
      case "APP_PAGE": {
        n = len(value.html) + len(value.rscData) + len(value.postponed);
        if (value.segmentData) for (const [p, b] of value.segmentData) n += p.length + len(b);
        break;
      }
      case "APP_ROUTE":
        n = len(value.body);
        break;
      case "IMAGE":
        n = len(value.buffer);
        break;
      case "FETCH":
        n = len(JSON.stringify(value.data || ""));
        break;
      default:
        n = len(JSON.stringify(value));
    }
  }
  return key.length + Math.max(1, n);
}

const g = globalThis;
g.__odPageCache ??= new LRUCache(PAGE_CACHE_BYTES, sizeOf);
g.__odImageCache ??= new LRUCache(IMAGE_CACHE_BYTES, sizeOf);
const store = (kind) => (kind === "IMAGE" ? g.__odImageCache : g.__odPageCache);

module.exports = class MemoryCacheHandler {
  constructor() {}

  async get(key, ctx) {
    return store(ctx && ctx.kind).get(key) ?? null;
  }

  async set(key, data, ctx) {
    const kind = data && data.kind;
    const cacheControl = ctx && !ctx.fetchCache ? ctx.cacheControl : undefined;
    store(kind).set(key, { value: data, lastModified: Date.now(), cacheControl });
  }

  // same as Next's FileSystemCache.revalidateTag
  async revalidateTag(tags, durations) {
    tags = typeof tags === "string" ? [tags] : tags;
    const now = Date.now();
    for (const tag of tags) {
      const entry = tagsManifest.get(tag) || {};
      if (durations) {
        const updates = { ...entry, stale: now };
        if (durations.expire !== undefined) updates.expired = now + durations.expire * 1000;
        tagsManifest.set(tag, updates);
      } else {
        tagsManifest.set(tag, { ...entry, expired: now });
      }
    }
  }

  resetRequestCache() {}
};
