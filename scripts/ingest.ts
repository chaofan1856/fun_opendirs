// CLI for the ingestion pipeline.
//   npm run ingest -- https://a.ai https://b.ai     queue + process specific URLs
//   npm run ingest -- --file urls.txt               queue every URL in a file (one per line)
//   npm run ingest -- --discover --limit 20         pull from enabled sources, then process the queue
//   npm run ingest                                  process up to 10 queued jobs
import { readFileSync } from "node:fs";
import { prisma } from "../src/lib/db";
import { discover, enqueue, runQueue } from "../src/lib/ingest/pipeline";

async function main() {
  const args = process.argv.slice(2);
  const flag = (n: string) => args.includes(n);
  const val = (n: string) => {
    const i = args.indexOf(n);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const urls = args.filter((a, i) => /^https?:\/\//.test(a) && args[i - 1] !== "--file");
  const file = val("--file");
  if (file) urls.push(...readFileSync(file, "utf8").split(/\s+/).filter((u) => /^https?:\/\//.test(u)));

  for (const u of urls) console.log(u, "->", await enqueue(u, "IMPORT"));
  if (flag("--discover")) console.log("discover:", await discover());
  const limit = Number(val("--limit")) || Math.max(10, urls.length);
  const res = await runQueue(limit);
  console.table(res.map((r) => ({ id: r.id, status: r.status, url: r.url, error: r.error ?? "" })));
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
