// First content of the site: 11 categories, 1,145 websites and 3 theme lists, all in 13 languages.
// Safe to run again: it adds what is missing and never overwrites anything edited in the admin console.
import { PrismaClient } from "@prisma/client";
import { domainKey, hostOf } from "../src/lib/url";
import { seedSponsor } from "./seed-ads";
import sites from "./seed-sites.json";
import taxonomy from "./seed-taxonomy.json";

const prisma = new PrismaClient();

/** slug, hue of its colour, emoji (used where the line icon cannot be drawn: emails, Markdown). */
const CATEGORIES: [keyof typeof taxonomy.cat, number, string][] = [
  ["play", 338, "🎮"], ["create", 25, "✏️"], ["sound", 160, "🎧"], ["world", 205, "🌍"], ["space", 245, "🪐"], ["learn", 45, "💡"],
  ["data", 190, "📊"], ["retro", 278, "🖥️"], ["bored", 306, "🙃"], ["story", 100, "📖"], ["cn", 0, "🧧"],
];

const LISTS: { slug: keyof typeof taxonomy.list; icon: string; hue: number; sites: string[] }[] = [
  { slug: "late-night", icon: "🌙", hue: 250, sites: ["tree-fm", "zoomquilt", "pixel-thoughts", "windowswap"] },
  { slug: "coffee-break", icon: "☕", hue: 25, sites: ["semantle", "river-runner", "wikitrivia", "wantwords"] },
  { slug: "with-kids", icon: "🧸", hue: 160, sites: ["chrome-music-lab", "onezoom", "quick-draw", "digital-dunhuang"] },
];

async function main() {
  for (const [sort, [slug, hue, icon]] of CATEGORIES.entries())
    await prisma.category.upsert({ where: { slug }, update: {}, create: { slug, hue, icon, sort, name: taxonomy.cat[slug].name, description: taxonomy.cat[slug].text } });
  const cats = Object.fromEntries((await prisma.category.findMany({ select: { id: true, slug: true } })).map((c) => [c.slug, c.id]));

  const now = Date.now();
  let added = 0;
  for (const [i, { category, ...s }] of sites.entries()) {
    const domain = domainKey(s.url);
    if (await prisma.tool.findFirst({ where: { OR: [{ slug: s.slug }, { domain }] }, select: { id: true } })) continue;
    await prisma.tool.create({
      data: {
        ...s,
        domain,
        logoUrl: `https://www.google.com/s2/favicons?domain=${hostOf(s.url)}&sz=128`,
        categoryId: cats[category],
        status: "PUBLISHED",
        source: "SEED",
        qualityScore: 90,
        lastVerifiedAt: new Date(now),
        publishedAt: new Date(now - i * 60_000), // keeps the order below stable; views and clicks start at zero
      },
    });
    added++;
  }

  await seedSponsor(prisma);

  for (const [sort, l] of LISTS.entries()) {
    if (await prisma.hub.findUnique({ where: { slug: l.slug }, select: { id: true } })) continue;
    const tools = await prisma.tool.findMany({ where: { slug: { in: l.sites } }, select: { id: true, slug: true } });
    await prisma.hub.create({
      data: {
        slug: l.slug, icon: l.icon, hue: l.hue, sort,
        name: taxonomy.list[l.slug].name,
        tagline: taxonomy.list[l.slug].text,
        sections: { create: [{ name: {}, sort: 0, items: { create: tools.map((t) => ({ toolId: t.id, sort: l.sites.indexOf(t.slug) })) } }] },
      },
    });
  }
  console.log(`Seeded ${CATEGORIES.length} categories, ${added} new websites (${sites.length} in the file), ${LISTS.length} lists.`);
}

main().finally(() => prisma.$disconnect());
