import "server-only";
import { Marked, type Tokens } from "marked";
import { cache } from "react";
import { prisma } from "./db";
import { hasLocale } from "./i18n";
import { toCard, toolCardSelect, type ToolCardDTO } from "./queries";
import { LOCALES, type Locale } from "./site";

export const postCardSelect = {
  id: true, slug: true, title: true, excerpt: true, coverUrl: true, author: true, publishedAt: true, updatedAt: true, featured: true, content: true,
  hub: { select: { slug: true, name: true, icon: true, hue: true } },
} as const;

/** Published and not scheduled for later. */
const published = () => ({ status: "PUBLISHED" as const, publishedAt: { lte: new Date() } });

/** Locales a post really exists in: those with a title and body. English is always listed (fallback). */
export function postLocales(p: { title: unknown; content: unknown }): Locale[] {
  return LOCALES.filter((l) => l === "en" || (hasLocale(p.title, l) && hasLocale(p.content, l)));
}

/** CJK text reads ~400 chars/min; other scripts ~220 words/min. */
export function readingMinutes(md: string) {
  const cjk = (md.match(/[぀-ヿ㐀-鿿가-힯]/g) ?? []).length;
  const words = md.replace(/[぀-ヿ㐀-鿿가-힯]/g, " ").split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(cjk / 400 + words / 220));
}

export type PostCard = Awaited<ReturnType<typeof listPosts>>["posts"][number];

export async function listPosts({ page = 1, take = 12, hubId }: { page?: number; take?: number; hubId?: number } = {}) {
  const where = { ...published(), ...(hubId ? { hubId } : {}) };
  const [rows, total] = await Promise.all([
    prisma.post.findMany({ where, orderBy: [{ featured: "desc" }, { publishedAt: "desc" }], skip: (page - 1) * take, take, select: postCardSelect }),
    prisma.post.count({ where }),
  ]);
  return { posts: rows.map(({ content, ...p }) => ({ ...p, minutes: Object.fromEntries(Object.entries((content ?? {}) as Record<string, string>).map(([l, v]) => [l, readingMinutes(String(v))])) as Partial<Record<Locale, number>> })), total, pages: Math.ceil(total / take) };
}

export const getPost = cache(async (slug: string) =>
  prisma.post.findUnique({
    where: { slug },
    include: { hub: { select: { slug: true, name: true, icon: true, hue: true } }, tools: { where: { status: "PUBLISHED" }, select: toolCardSelect } },
  }),
);

export async function getRelatedPosts(post: { id: number; hubId: number | null; tools: { id: number }[] }, take = 3) {
  const toolIds = post.tools.map((t) => t.id);
  return prisma.post.findMany({
    where: { ...published(), id: { not: post.id }, OR: [...(post.hubId ? [{ hubId: post.hubId }] : []), ...(toolIds.length ? [{ tools: { some: { id: { in: toolIds } } } }] : [])] },
    orderBy: { publishedAt: "desc" },
    take,
    select: postCardSelect,
  });
}

/** Posts that mention a tool, for the "mentioned in our guides" block on tool pages (internal links both ways). */
export async function postsForTool(toolId: number, take = 4) {
  return prisma.post.findMany({ where: { ...published(), tools: { some: { id: toolId } } }, orderBy: { publishedAt: "desc" }, take, select: { slug: true, title: true } });
}

// ---------------------------------------------------------------- Markdown

export type Heading = { id: string; text: string; depth: number };
export type Block = { kind: "html"; html: string } | { kind: "tool"; tool: ToolCardDTO };

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const slugify = (s: string) =>
  s.toLowerCase().replace(/<[^>]+>/g, "").replace(/&[a-z]+;/g, "").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "section";

/**
 * Renders a post body. Raw HTML in the Markdown is escaped (editors and the AI drafter write Markdown only),
 * headings get stable ids for the table of contents, external links open in a new tab, and a line consisting
 * of `{{tool:slug}}` becomes an embedded tool card.
 */
export async function renderPost(md: string): Promise<{ blocks: Block[]; headings: Heading[] }> {
  const headings: Heading[] = [];
  const used = new Map<string, number>();
  const marked = new Marked({
    gfm: true,
    renderer: {
      html: (t: Tokens.HTML | Tokens.Tag) => esc(t.text),
      heading(this: { parser: { parseInline: (t: Tokens.Generic[]) => string } }, t: Tokens.Heading) {
        const inner = this.parser.parseInline(t.tokens);
        let id = slugify(t.text);
        const n = used.get(id) ?? 0;
        used.set(id, n + 1);
        if (n) id = `${id}-${n}`;
        if (t.depth === 2 || t.depth === 3) headings.push({ id, text: inner.replace(/<[^>]+>/g, ""), depth: t.depth });
        const depth = Math.min(6, Math.max(2, t.depth)); // the page owns the only <h1>
        return `<h${depth} id="${id}">${inner}</h${depth}>\n`;
      },
      link(this: { parser: { parseInline: (t: Tokens.Generic[]) => string } }, t: Tokens.Link) {
        const href = t.href.trim();
        if (/^(javascript|data|vbscript):/i.test(href)) return this.parser.parseInline(t.tokens);
        const ext = /^https?:\/\//i.test(href);
        return `<a href="${esc(href)}"${t.title ? ` title="${esc(t.title)}"` : ""}${ext ? ' target="_blank" rel="noopener"' : ""}>${this.parser.parseInline(t.tokens)}</a>`;
      },
      image: (t: Tokens.Image) => (/^(https?:)?\/\//i.test(t.href) || t.href.startsWith("/") ? `<img src="${esc(t.href)}" alt="${esc(t.text)}" loading="lazy" />` : esc(t.text)),
      table(this: { parser: { parseInline: (t: Tokens.Generic[]) => string } }, t: Tokens.Table) {
        const cell = (c: Tokens.TableCell, tag: string) => `<${tag}${c.align ? ` style="text-align:${c.align}"` : ""}>${this.parser.parseInline(c.tokens)}</${tag}>`;
        return `<div class="od-table"><table><thead><tr>${t.header.map((c) => cell(c, "th")).join("")}</tr></thead><tbody>${t.rows
          .map((r) => `<tr>${r.map((c) => cell(c, "td")).join("")}</tr>`)
          .join("")}</tbody></table></div>`;
      },
    },
  });

  const parts = md.split(/^\s*\{\{tool:([a-z0-9-]+)\}\}\s*$/m);
  const slugs = parts.filter((_, i) => i % 2 === 1);
  const tools = slugs.length
    ? new Map((await prisma.tool.findMany({ where: { slug: { in: slugs }, status: "PUBLISHED" }, select: toolCardSelect })).map((t) => [t.slug, toCard(t)]))
    : new Map<string, ToolCardDTO>();
  const blocks: Block[] = [];
  parts.forEach((p, i) => {
    if (i % 2 === 1) {
      const tool = tools.get(p);
      if (tool) blocks.push({ kind: "tool", tool });
    } else if (p.trim()) blocks.push({ kind: "html", html: marked.parse(p, { async: false }) as string });
  });
  return { blocks, headings };
}

/** Plain-text Markdown for the .md endpoint / llms-full.txt: tool embeds become links. */
export function postToMarkdown(md: string, base: string) {
  return md.replace(/^\s*\{\{tool:([a-z0-9-]+)\}\}\s*$/gm, (_, s) => `→ ${base}/sites/${s}`);
}
